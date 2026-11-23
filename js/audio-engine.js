/**
 * KaraokeEngine — membangun & mengelola graph Web Audio untuk:
 *   1. Peredam vokal (center-channel cancel / phase inversion)
 *   2. Perubahan nada dasar (pitch shift real-time, tempo tetap)
 *   3. Volume master + reverb
 *
 * Alur sinyal:
 *   <media> -> splitter -> [L, R]
 *                              |
 *        +---------------------+---------------------+
 *        |                                           |
 *   L,R langsung ke merger              center = (L + R) * 0.5
 *        |                                           |
 *        |                        cancel = -amount * center
 *        |                                           |
 *        +----------- merger <-----------------------+
 *                        |
 *      guide vokal ----->|  (digabung setelah cancel, tidak ikut teredam)
 *                        |
 *                pitch-shift (AudioWorklet)
 *                        |
 *             +----------+----------+
 *             |                     |
 *           dry                   reverb (convolver)
 *             |                     |
 *             +-------> master <----+
 *                        |
 *                   destination (+ analyser)
 */

/* global window */
(function () {
  "use strict";

  class KaraokeEngine {
    constructor() {
      this.ctx = null;
      this.mediaEl = null;
      this.source = null;

      this.guideMediaEl = null;
      this.guideSource = null;
      this.guideGain = null;

      this.splitter = null;
      this.inL = null;
      this.inR = null;
      this.halfL = null;
      this.halfR = null;
      this.centerBus = null;
      this.cancelL = null;
      this.cancelR = null;
      this.merger = null;
      this.hp = null;
      this.lp = null;
      this.makeup = null;
      this.limiter = null;
      this.pitchNode = null;
      this.pitchParam = null;
      this.dry = null;
      this.wet = null;
      this.convolver = null;
      this.mainGate = null;
      this.soloGain = null;
      this.master = null;
      this.analyser = null;

      this._reduction = 0;
      this._pitch = 0;
      this._volume = 1;
      this._reverb = 0;
      this._solo = false;
      this._bassProtect = 0.2;
      this._guideVolume = 0.3;

      this.ready = false;
    }

    /** Muat modul AudioWorklet dari string via Blob URL. */
    async _loadWorklet() {
      const src = window.PITCH_SHIFT_WORKLET_SRC;
      if (!src) throw new Error("Sumber AudioWorklet tidak ditemukan.");
      const blob = new Blob([src], { type: "application/javascript" });
      const url = URL.createObjectURL(blob);
      try {
        await this.ctx.audioWorklet.addModule(url);
      } finally {
        URL.revokeObjectURL(url);
      }
    }

    /** Bangun semua node & sambungannya. */
    _build() {
      const ctx = this.ctx;

      this.splitter = ctx.createChannelSplitter(2);
      this.inL = ctx.createGain();
      this.inR = ctx.createGain();
      this.halfL = ctx.createGain();
      this.halfR = ctx.createGain();
      this.halfL.gain.value = 0.5;
      this.halfR.gain.value = 0.5;

      this.centerBus = ctx.createGain();
      this.cancelL = ctx.createGain();
      this.cancelR = ctx.createGain();
      // Nilai awal langsung (tanpa ramp) agar tidak ada transient saat start.
      this.cancelL.gain.value = -this._reduction;
      this.cancelR.gain.value = -this._reduction;

      this.merger = ctx.createChannelMerger(2);

      this.pitchNode = new AudioWorkletNode(ctx, "pitch-shift", {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        channelCount: 2,
        channelCountMode: "explicit",
        channelInterpretation: "speakers"
      });
      this.pitchParam = this.pitchNode.parameters.get("pitch");

      this.dry = ctx.createGain();
      this.wet = ctx.createGain();
      this.wet.gain.value = 0;
      this.convolver = ctx.createConvolver();
      this.convolver.buffer = this._makeImpulse(2.2, 2.6);

      // Band-pass pada jalur cancel: hanya pita suara manusia yang diredam,
      // sehingga bass/kick (yang biasanya juga di tengah) tetap utuh.
      this.hp = ctx.createBiquadFilter();
      this.hp.type = "highpass";
      this.hp.frequency.value = 60 + this._bassProtect * 200;
      this.hp.Q.value = 0.7;
      this.lp = ctx.createBiquadFilter();
      this.lp.type = "lowpass";
      this.lp.frequency.value = 9000;
      this.lp.Q.value = 0.7;

      // Kompensasi loudness agar volume tidak terasa mengecil saat diredam.
      this.makeup = ctx.createGain();
      this.makeup.gain.value = 1;

      // Jalur "Vokal Panduan": file vokal terpisah (stem vocals) yang digabung
      // SETELAH peredam center-cancel, sehingga tidak ikut teredam dan tetap
      // melewati pitch-shift + limiter + volume master.
      this.guideGain = ctx.createGain();
      this.guideGain.gain.value = 0;
      this.guideGain.connect(this.makeup);

      // Limiter pengaman supaya tidak clipping saat makeup gain aktif.
      this.limiter = ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -1.5;
      this.limiter.knee.value = 0;
      this.limiter.ratio.value = 20;
      this.limiter.attack.value = 0.003;
      this.limiter.release.value = 0.15;

      // Gerbang jalur utama + jalur diagnosa (dengar hanya bagian yang dihapus).
      this.mainGate = ctx.createGain();
      this.soloGain = ctx.createGain();
      this.soloGain.gain.value = 0;

      this.master = ctx.createGain();
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.82;

      // --- Pencampuran stereo ---
      this.splitter.connect(this.inL, 0);
      this.splitter.connect(this.inR, 1);

      // Sinyal asli L / R masuk ke merger.
      this.inL.connect(this.merger, 0, 0);
      this.inR.connect(this.merger, 0, 1);

      // Hitung komponen tengah (vokal): (L + R) / 2.
      this.splitter.connect(this.halfL, 0);
      this.splitter.connect(this.halfR, 1);
      this.halfL.connect(this.centerBus);
      this.halfR.connect(this.centerBus);

      // Kurangi komponen tengah dari tiap channel (fase dibalik),
      // tapi hanya pada pita vokal (lewat high-pass + low-pass).
      this.centerBus.connect(this.hp);
      this.hp.connect(this.lp);
      this.lp.connect(this.cancelL);
      this.lp.connect(this.cancelR);
      this.cancelL.connect(this.merger, 0, 0);
      this.cancelR.connect(this.merger, 0, 1);

      // --- Efek & output ---
      this.merger.connect(this.makeup);
      this.makeup.connect(this.limiter);
      this.limiter.connect(this.pitchNode);
      this.pitchNode.connect(this.dry);
      this.pitchNode.connect(this.convolver);
      this.convolver.connect(this.wet);
      this.dry.connect(this.mainGate);
      this.wet.connect(this.mainGate);
      this.mainGate.connect(this.master);

      // Jalur diagnosa: pita tengah (yang sedang dihapus) didengarkan langsung.
      this.lp.connect(this.soloGain);
      this.soloGain.connect(this.master);

      this.master.connect(this.analyser);
      this.master.connect(ctx.destination);

      this._applyReduction();
      this._applyBassProtection();
      this._applySolo();
      this._applyVolume();
      this._applyPitch();
      this._applyReverb();
      this._applyGuideVolume();
    }

    /** Impulse response reverb (noise yang melemah), dibuat tanpa file eksternal. */
    _makeImpulse(duration, decay) {
      const rate = this.ctx.sampleRate;
      const len = Math.max(1, Math.floor(rate * duration));
      const impulse = this.ctx.createBuffer(2, len, rate);
      for (let c = 0; c < 2; c++) {
        const ch = impulse.getChannelData(c);
        for (let i = 0; i < len; i++) {
          ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
        }
      }
      return impulse;
    }

    /**
     * Hubungkan elemen <audio>/<video> ke engine.
     * AudioContext baru dibuat setelah gesture pengguna (browser requirement).
     */
    async attach(mediaEl) {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AC();
      }
      if (!this.ready) {
        await this._loadWorklet();
        this._build();
        this.ready = true;
      }
      if (this.mediaEl !== mediaEl) {
        if (this.source) {
          try { this.source.disconnect(); } catch (_) { /* noop */ }
        }
        this.source = this.ctx.createMediaElementSource(mediaEl);
        this.source.connect(this.splitter);
        this.mediaEl = mediaEl;
      }
      await this.resume();
    }

    /**
     * Hubungkan elemen media KEDUA berisi file vokal (stem "vocals").
     * Sinyalnya digabung setelah peredam vokal → tidak ikut teredam.
     */
    async attachGuide(mediaEl) {
      if (!this.ctx || !this.ready) {
        throw new Error("Engine belum siap. Panggil attach() lebih dulu.");
      }
      // createMediaElementSource hanya boleh sekali per elemen, jadi node sumber
      // dibuat sekali lalu dipakai ulang (elemen selalu sama: #vocalTrack).
      if (!this.guideSource) {
        this.guideSource = this.ctx.createMediaElementSource(mediaEl);
        this.guideSource.connect(this.guideGain);
        this.guideMediaEl = mediaEl;
      }
      this._applyGuideVolume();
      await this.resume();
    }

    /** Bisukan file vokal (elemen tetap tersambung agar bisa dipakai ulang). */
    detachGuide() {
      if (this.guideGain && this.ctx) {
        this.guideGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
      }
    }

    async resume() {
      if (this.ctx && this.ctx.state === "suspended") {
        try { await this.ctx.resume(); } catch (_) { /* noop */ }
      }
    }

    // ---- Kontrol publik ----

    /** amount: 0..1 — 0 = original, 1 = vokal hilang total. */
    setReduction(amount) {
      this._reduction = Math.min(1, Math.max(0, amount));
      if (this.ready) this._applyReduction();
    }

    /** semi: jumlah nada, mis. -3..+3 (setengah nada diizinkan). */
    setPitchSemitones(semi) {
      this._pitch = semi;
      if (this.ready) this._applyPitch();
    }

    /** v: 0..1 */
    setVolume(v) {
      this._volume = Math.min(1, Math.max(0, v));
      if (this.ready) this._applyVolume();
    }

    /** mix: 0..1 */
    setReverb(mix) {
      this._reverb = Math.min(1, Math.max(0, mix));
      if (this.ready) this._applyReverb();
    }

    /** on: dengar hanya bagian tengah yang sedang dihapus (untuk mendiagnosa). */
    setSolo(on) {
      this._solo = !!on;
      if (this.ready) this._applySolo();
    }

    /**
     * p: 0..1 — seberapa besar bass dilindungi.
     *   rendah (0)  = agresif: vokal teredam lebih banyak, tapi bass ikut tersusut.
     *   tinggi (1)  = bass aman, tapi vokal bawah ikut lolos.
     */
    setBassProtection(p) {
      this._bassProtect = Math.min(1, Math.max(0, p));
      if (this.ready) this._applyBassProtection();
    }

    /** v: 0..1 — volume file vokal panduan (bantuan menyanyi). */
    setGuideVolume(v) {
      this._guideVolume = Math.min(1, Math.max(0, v));
      if (this.ready) this._applyGuideVolume();
    }

    // ---- Internal ----

    _applyReduction() {
      const t = this.ctx.currentTime;
      const a = this._reduction;
      const g = -a; // fase dibalik & dikurangi
      this.cancelL.gain.setTargetAtTime(g, t, 0.02);
      this.cancelR.gain.setTargetAtTime(g, t, 0.02);
      // Kompensasi halus — hanya menutup susut volume pada pita vokal,
      // sengaja kecil supaya bass/drum TIDAK ikut mengeras.
      this.makeup.gain.setTargetAtTime(1 + 0.1 * a, t, 0.05);
    }

    _applyBassProtection() {
      const t = this.ctx.currentTime;
      // 60 Hz (agresif) s/d 260 Hz (bass aman).
      const freq = 60 + this._bassProtect * 200;
      this.hp.frequency.setTargetAtTime(freq, t, 0.03);
    }

    _applySolo() {
      const t = this.ctx.currentTime;
      this.mainGate.gain.setTargetAtTime(this._solo ? 0 : 1, t, 0.02);
      this.soloGain.gain.setTargetAtTime(this._solo ? 1 : 0, t, 0.02);
    }

    _applyPitch() {
      const ratio = Math.pow(2, this._pitch / 12);
      const t = this.ctx.currentTime;
      this.pitchParam.setTargetAtTime(ratio, t, 0.025);
    }

    _applyVolume() {
      const t = this.ctx.currentTime;
      // Kurva sedikit non-linear agar terasa lebih alami.
      const v = this._volume * this._volume;
      this.master.gain.setTargetAtTime(v, t, 0.02);
    }

    _applyReverb() {
      const t = this.ctx.currentTime;
      this.wet.gain.setTargetAtTime(this._reverb * 0.9, t, 0.02);
      this.dry.gain.setTargetAtTime(1, t, 0.02);
    }

    _applyGuideVolume() {
      if (!this.guideGain) return;
      const t = this.ctx.currentTime;
      this.guideGain.gain.setTargetAtTime(this._guideVolume, t, 0.02);
    }
  }

  window.KaraokeEngine = KaraokeEngine;
})();
