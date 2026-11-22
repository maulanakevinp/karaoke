/**
 * app.js — menghubungkan UI dengan KaraokeEngine.
 */

/* global window, document, KaraokeEngine */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);

  const video = $("video");
  const canvas = $("viz");
  const placeholder = $("placeholder");
  const dropZone = $("dropZone");
  const fileInput = $("fileInput");
  const loadBtn = $("loadBtn");
  const playBtn = $("playBtn");
  const seek = $("seek");
  const curTime = $("curTime");
  const durTime = $("durTime");
  const volume = $("volume");
  const vocal = $("vocal");
  const vocalVal = $("vocalVal");
  const key = $("key");
  const keyVal = $("keyVal");
  const keyDown = $("keyDown");
  const keyUp = $("keyUp");
  const keyReset = $("keyReset");
  const reverb = $("reverb");
  const reverbVal = $("reverbVal");
  const vocalNotice = $("vocalNotice");
  const mediaInfo = $("mediaInfo");
  const soloBtn = $("soloBtn");
  const bassGuard = $("bassGuard");
  const bassGuardVal = $("bassGuardVal");
  const aiBtn = $("aiBtn");
  const aiDownload = $("aiDownload");
  const aiStatus = $("aiStatus");
  const aiBar = $("aiBar");
  const aiProgressWrap = $("aiProgressWrap");

  const engine = new KaraokeEngine();

  let objectUrl = null;
  let attached = false;
  let hasMedia = false;
  let seeking = false;
  let currentFile = null;
  let apiBase = null;   // "" berarti satu origin dengan server AI (port 5000)
  let aiReady = false;
  let aiBusy = false;
  let aiSticky = false;  // true = pesan status dimiliki alur proses AI (jangan ditimpa)

  placeholder.classList.add("no-media");

  // ---------- Utilitas ----------

  function fmtTime(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return m + ":" + String(s).padStart(2, "0");
  }

  function fmtKey(semi) {
    const v = Math.round(semi * 10) / 10;
    if (v === 0) return "0";
    return (v > 0 ? "+" : "") + v;
  }

  function updateActiveChip(v) {
    document.querySelectorAll(".chip[data-vocal]").forEach((chip) => {
      chip.classList.toggle("is-active", Number(chip.dataset.vocal) === v);
    });
  }

  async function ensureEngine() {
    if (!attached) {
      await engine.attach(video);
      attached = true;
      // Terapkan nilai kontrol yang sedang aktif.
      engine.setReduction(Number(vocal.value) / 100);
      engine.setPitchSemitones(Number(key.value));
      engine.setVolume(Number(volume.value));
      engine.setReverb(Number(reverb.value));
      engine.setBassProtection(Number(bassGuard.value) / 100);
    } else {
      await engine.resume();
    }
  }

  // ---------- Memuat file ----------

  async function loadFile(file) {
    if (!file) return;
    const isMedia =
      (file.type && (file.type.startsWith("audio/") || file.type.startsWith("video/"))) ||
      /\.(mp3|m4a|aac|wav|ogg|flac|mp4|webm|mov|m4v)$/i.test(file.name);

    if (!isMedia) {
      alert("File tidak didukung. Gunakan file audio (MP3, M4A, WAV...) atau video (MP4, WEBM...).");
      return;
    }

    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(file);
    video.src = objectUrl;
    video.load();

    currentFile = file;
    aiDownload.hidden = true;
    aiSticky = false;
    refreshAiButton();

    const isVideo = (file.type && file.type.startsWith("video/")) || /\.(mp4|webm|mov|m4v)$/i.test(file.name);
    video.classList.toggle("is-video", isVideo);
    placeholder.classList.toggle("is-audio", !isVideo);
    placeholder.classList.toggle("no-media", false);

    const titleEl = placeholder.querySelector(".ph-title");
    if (titleEl) titleEl.innerHTML = "<strong>" + escapeHtml(file.name) + "</strong>";

    vocalNotice.hidden = true;
    vocalNotice.textContent = "";
    mediaInfo.hidden = true;
    mediaInfo.textContent = "";
    hasMedia = true;
    resizeCanvas();
    await ensureEngine();

    try {
      await video.play();
    } catch (_) {
      /* Autoplay bisa diblokir; pengguna tinggal tekan Play. */
    }

    // Deteksi kalau lagunya mono (berjalan di latar, tidak menghambat playback).
    analyzeStereo(file);
  }

  /**
   * Cek apakah file benar-benar stereo. Pada file mono, channel kiri = kanan,
   * sehingga peredam vokal apa pun tidak bisa memisahkan suara vokalis.
   */
  async function analyzeStereo(file) {
    const isAudio = (file.type && file.type.startsWith("audio/")) || /\.(mp3|m4a|aac|wav|ogg|flac)$/i.test(file.name);
    if (!isAudio) return; // Video dilewati agar tidak berat.
    if (file.size > 40 * 1024 * 1024) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      const tmp = new AC();
      const arrayBuf = await file.arrayBuffer();
      const decoded = await tmp.decodeAudioData(arrayBuf);
      const channels = decoded.numberOfChannels;
      let ratio = 0;
      if (channels >= 2) {
        const L = decoded.getChannelData(0);
        const R = decoded.getChannelData(1);
        let mid = 0;
        let side = 0;
        let n = 0;
        const step = Math.max(1, Math.floor(L.length / 200000));
        for (let i = 0; i < L.length; i += step) {
          const m = (L[i] + R[i]) * 0.5;
          const s = (L[i] - R[i]) * 0.5;
          mid += m * m;
          side += s * s;
          n++;
        }
        ratio = mid > 1e-12 ? side / mid : 0;
      }
      await tmp.close();

      mediaInfo.hidden = false;
      if (channels < 2) {
        mediaInfo.textContent = "Info file: mono (" + channels + " kanal).";
        showNotice("Lagu ini berformat <strong>mono</strong> (bukan stereo). Pada file mono, kanal kiri dan kanan identik sehingga suara vokal tidak bisa dipisahkan dengan teknik apa pun di browser. Gunakan versi lagu yang stereo.");
      } else {
        mediaInfo.textContent =
          "Info file: stereo " + channels + " kanal · indikator stereo (side/mid) = " + ratio.toFixed(2) + ".";
        if (ratio < 0.02) {
          showNotice("Lagu ini hampir <strong>mono</strong> (kanan–kiri nyaris sama). Karena itu peredam vokal hanya akan mengecilkan volume, bukan menghilangkan vokal. Coba lagu versi stereo yang lebih baik.");
        }
      }
    } catch (_) {
      /* Beberapa codec video tidak bisa di-decode di sini; abaikan saja. */
    }
  }

  function showNotice(html) {
    vocalNotice.innerHTML = html;
    vocalNotice.hidden = false;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  // ---------- Event file ----------

  loadBtn.addEventListener("click", () => fileInput.click());
  dropZone.addEventListener("click", (e) => {
    if (e.target === video) return;
    if (!hasMedia) fileInput.click();
  });

  fileInput.addEventListener("change", () => {
    if (fileInput.files && fileInput.files[0]) loadFile(fileInput.files[0]);
    fileInput.value = "";
  });

  ["dragenter", "dragover"].forEach((ev) => {
    dropZone.addEventListener(ev, (e) => {
      e.preventDefault();
      dropZone.classList.add("dragover");
    });
  });
  ["dragleave", "drop"].forEach((ev) => {
    dropZone.addEventListener(ev, (e) => {
      e.preventDefault();
      if (ev === "dragleave" && dropZone.contains(e.relatedTarget)) return;
      dropZone.classList.remove("dragover");
    });
  });
  dropZone.addEventListener("drop", (e) => {
    const dt = e.dataTransfer;
    if (dt && dt.files && dt.files[0]) loadFile(dt.files[0]);
  });

  // ---------- Transport ----------

  playBtn.addEventListener("click", async () => {
    if (!hasMedia) { fileInput.click(); return; }
    await ensureEngine();
    if (video.paused) {
      try { await video.play(); } catch (_) { /* noop */ }
    } else {
      video.pause();
    }
  });

  video.addEventListener("play", () => {
    playBtn.textContent = "❚❚";
    playBtn.setAttribute("aria-label", "Pause");
  });
  video.addEventListener("pause", () => {
    playBtn.textContent = "▶";
    playBtn.setAttribute("aria-label", "Play");
  });

  video.addEventListener("loadedmetadata", () => {
    durTime.textContent = fmtTime(video.duration);
    seek.value = 0;
  });

  video.addEventListener("timeupdate", () => {
    if (seeking) return;
    curTime.textContent = fmtTime(video.currentTime);
    if (isFinite(video.duration) && video.duration > 0) {
      seek.value = Math.round((video.currentTime / video.duration) * 1000);
    }
  });

  seek.addEventListener("input", () => {
    seeking = true;
    if (isFinite(video.duration) && video.duration > 0) {
      curTime.textContent = fmtTime((Number(seek.value) / 1000) * video.duration);
    }
  });
  seek.addEventListener("change", () => {
    if (isFinite(video.duration) && video.duration > 0) {
      video.currentTime = (Number(seek.value) / 1000) * video.duration;
    }
    seeking = false;
  });

  video.addEventListener("ended", () => {
    playBtn.textContent = "▶";
  });

  volume.addEventListener("input", () => {
    engine.setVolume(Number(volume.value));
  });

  // ---------- Kontrol vokal ----------

  vocal.addEventListener("input", () => {
    const v = Number(vocal.value);
    vocalVal.textContent = v + "%";
    engine.setReduction(v / 100);
    updateActiveChip(v);
  });

  document.querySelectorAll(".chip[data-vocal]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const v = Number(chip.dataset.vocal);
      vocal.value = String(v);
      vocal.dispatchEvent(new Event("input"));
    });
  });

  // Tombol diagnosa: dengar hanya bagian tengah yang sedang dihapus.
  soloBtn.addEventListener("click", () => {
    const on = soloBtn.getAttribute("aria-pressed") !== "true";
    soloBtn.setAttribute("aria-pressed", on ? "true" : "false");
    engine.setSolo(on);
  });

  // Proteksi bass: atur trade-off antara kejelasan vokal & keutuhan bass.
  bassGuard.addEventListener("input", () => {
    const v = Number(bassGuard.value);
    bassGuardVal.textContent = v + "%";
    engine.setBassProtection(v / 100);
  });

  // ---------- Kontrol nada ----------

  key.addEventListener("input", () => {
    const v = Number(key.value);
    keyVal.textContent = fmtKey(v);
    engine.setPitchSemitones(v);
  });

  function nudgeKey(delta) {
    const v = Math.min(6, Math.max(-6, Number(key.value) + delta));
    key.value = String(v);
    key.dispatchEvent(new Event("input"));
  }
  keyDown.addEventListener("click", () => nudgeKey(-0.5));
  keyUp.addEventListener("click", () => nudgeKey(0.5));
  keyReset.addEventListener("click", () => {
    key.value = "0";
    key.dispatchEvent(new Event("input"));
  });

  // ---------- Reverb ----------

  reverb.addEventListener("input", () => {
    reverbVal.textContent = Math.round(Number(reverb.value) * 100) + "%";
    engine.setReverb(Number(reverb.value));
  });

  // ---------- Mode AI (Demucs) ----------

  async function resolveApiBase() {
    const candidates = [""];
    const host = location.hostname;
    if (host === "localhost" || host === "127.0.0.1") {
      candidates.push("http://localhost:5000", "http://127.0.0.1:5000");
    }
    for (const base of candidates) {
      try {
        const res = await fetch(base + "/api/status", { method: "GET" });
        if (res.ok) return { base, info: await res.json() };
      } catch (_) { /* coba berikutnya */ }
    }
    return null;
  }

  function refreshAiButton() {
    const can = aiReady && !!currentFile && !aiBusy;
    aiBtn.disabled = !can;
    // Jelaskan kenapa tombol aktif/mati, supaya klik tidak terasa "tidak merespons".
    if (!aiReady) {
      aiBtn.title = "Server AI belum aktif — jalankan server\\run.bat (Windows) atau bash server/run.sh (Linux), lalu muat ulang halaman ini.";
    } else if (!currentFile) {
      aiBtn.title = "Pilih lagu dulu sebelum memproses.";
    } else if (aiBusy) {
      aiBtn.title = "Sedang memproses…";
    } else {
      aiBtn.title = "Pisahkan vokal lagu ini dengan AI (Demucs).";
    }
    if (!aiReady) return;
    if (aiSticky) return;   // jangan timpa pesan proses/error yang sedang tampil
    if (!currentFile) {
      aiStatus.textContent = "Pilih lagu dulu, lalu tekan tombol " + "'Proses Karaoke (AI)' untuk memisahkan vokal dengan AI.";
    } else if (!aiBusy) {
      aiStatus.textContent = "Siap. Tekan tombol untuk memproses “" + currentFile.name + "”.";
    }
  }

  // Coba hubungi server AI sekali. Jika belum siap, ulangi tiap 3 detik
  // supaya tombol otomatis aktif begitu server dinyalakan (tanpa reload).
  async function initAi() {
    const found = await resolveApiBase();
    if (!found) {
      aiSticky = false;
      aiStatus.innerHTML =
        "Menunggu server AI… Nyalakan dengan <code>server\\run.bat</code> (Windows) " +
        "atau <code>bash server/run.sh</code> (Linux), lalu buka <code>http://localhost:5000</code>.";
      refreshAiButton();
      return false;
    }
    apiBase = found.base;
    aiReady = !!found.info.ok;
    aiSticky = false;
    if (!aiReady) {
      aiStatus.textContent = found.info.message ||
        "Demucs belum terpasang. Jalankan tools\\setup.bat (Windows) atau bash tools/setup.sh (Linux).";
      refreshAiButton();
      return true; // server hidup, hanya Demucs belum siap
    }
    aiStatus.textContent = "Server AI siap (model " + found.info.model + "). Pilih lagu untuk mulai.";
    refreshAiButton();
    return true;
  }

  (async function watchAi() {
    if (!(await initAi())) {
      const timer = setInterval(async () => {
        if (await initAi()) clearInterval(timer);
      }, 3000);
    }
  })();

  aiBtn.addEventListener("click", async () => {
    // apiBase bisa berupa "" (satu origin) -> jangan pakai cek falsy.
    if (!currentFile || apiBase === null || aiBusy) return;
    aiBusy = true;
    aiSticky = true;
    refreshAiButton();
    aiProgressWrap.hidden = false;
    aiBar.style.width = "0%";
    aiBar.classList.add("is-indeterminate");
    aiStatus.textContent = "Mengunggah lagu ke server… (" + currentFile.name + ")";
    aiDownload.hidden = true;

    try {
      const form = new FormData();
      form.append("file", currentFile, currentFile.name);
      const up = await fetch(apiBase + "/api/separate", { method: "POST", body: form });
      const upJson = await up.json().catch(() => ({}));
      if (!up.ok) throw new Error(upJson.error || ("Gagal mengunggah (" + up.status + ")"));

      await pollAiJob(upJson.jobId);
    } catch (err) {
      aiStatus.textContent = "⚠️ " + err.message;
      aiBar.classList.remove("is-indeterminate");
      aiBusy = false;
      refreshAiButton();
    }
  });

  async function pollAiJob(jobId) {
    const t0 = Date.now();
    for (;;) {
      await new Promise((r) => setTimeout(r, 1500));
      let job;
      try {
        const res = await fetch(apiBase + "/api/jobs/" + jobId);
        job = await res.json();
      } catch (_) {
        continue; /* jaringan sesaat bermasalah, coba lagi */
      }

      if (job.status === "queued" || job.status === "processing") {
        const secs = Math.round((Date.now() - t0) / 1000);
        if (typeof job.progress === "number" && job.progress > 0) {
          aiBar.classList.remove("is-indeterminate");
          aiBar.style.width = job.progress + "%";
        }
        aiStatus.textContent = (job.message || "Memproses…") + " (" + secs + " detik)";
        continue;
      }

      if (job.status === "done") {
        aiBar.classList.remove("is-indeterminate");
        aiBar.style.width = "100%";
        aiStatus.textContent = "✅ Selesai dalam " + (job.elapsed ?? "?") + " detik. Memuat hasil…";
        aiDownload.href = apiBase + "/api/download/" + jobId;
        aiDownload.hidden = false;
        await playAiResult(apiBase + job.resultUrl, jobId);
        break;
      }

      const message = job.message || "Terjadi kesalahan. Cek terminal server untuk detail.";
      const detail = Array.isArray(job.log) && job.log.length
        ? '<br><span class="ai-log">' + job.log.map(escapeHtml).join("<br>") + "</span>"
        : "";
      aiStatus.innerHTML = "⚠️ " + escapeHtml(message) + detail;
      aiBar.classList.remove("is-indeterminate");
      break;
    }
    aiBusy = false;
    refreshAiButton();
  }

  async function playAiResult(url, jobId) {
    if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
    video.src = url;
    video.load();
    video.classList.remove("is-video");
    placeholder.classList.add("is-audio");
    placeholder.classList.remove("no-media");

    const titleEl = placeholder.querySelector(".ph-title");
    if (titleEl) titleEl.innerHTML = "<strong>Hasil AI — tanpa vokal</strong>";

    hasMedia = true;
    resizeCanvas();
    await ensureEngine();

    // Hasil sudah tanpa vokal, jadi peredam dimatikan.
    vocal.value = "0";
    vocal.dispatchEvent(new Event("input"));
    if (soloBtn.getAttribute("aria-pressed") === "true") soloBtn.click();

    try { await video.play(); } catch (_) { /* noop */ }
    aiStatus.textContent = "✅ Memutar hasil AI (tanpa vokal). Kontrol Nada Dasar tetap bisa dipakai.";
  }

  // ---------- Visualizer ----------

  const cctx = canvas.getContext("2d");
  let freqData = null;

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();

  function draw() {
    requestAnimationFrame(draw);
    const A = engine.analyser;
    if (!A || !placeholder.classList.contains("is-audio")) return;

    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (A.frequencyBinCount && (!freqData || freqData.length !== A.frequencyBinCount)) {
      freqData = new Uint8Array(A.frequencyBinCount);
    }
    if (!freqData) return;
    A.getByteFrequencyData(freqData);

    cctx.clearRect(0, 0, w, h);
    const bars = 64;
    const gap = 3;
    const bw = (w - gap * (bars - 1)) / bars;
    const step = Math.floor(freqData.length / bars);

    for (let i = 0; i < bars; i++) {
      let sum = 0;
      for (let j = 0; j < step; j++) sum += freqData[i * step + j];
      const v = sum / step / 255;
      const bh = Math.max(2, v * h * 0.85);
      const x = i * (bw + gap);
      const y = h - bh;
      const grad = cctx.createLinearGradient(0, y, 0, h);
      grad.addColorStop(0, "#22d3ee");
      grad.addColorStop(1, "#7c5cff");
      cctx.fillStyle = grad;
      cctx.fillRect(x, y, bw, bh);
    }
  }
  draw();

  // ---------- Shortcut keyboard ----------

  document.addEventListener("keydown", (e) => {
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" && e.target.type === "range") return;
    if (e.code === "Space") {
      e.preventDefault();
      playBtn.click();
    } else if (e.code === "ArrowRight" && hasMedia) {
      video.currentTime = Math.min(video.duration || 0, video.currentTime + 5);
    } else if (e.code === "ArrowLeft" && hasMedia) {
      video.currentTime = Math.max(0, video.currentTime - 5);
    }
  });
})();
