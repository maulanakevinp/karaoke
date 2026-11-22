/**
 * Sumber (source) untuk AudioWorklet "pitch-shift".
 *
 * Disimpan sebagai string agar bisa dimuat lewat Blob URL — sehingga aplikasi
 * tetap berjalan walaupun dibuka langsung dari file:// tanpa server.
 *
 * Algoritma: granular pitch shifter berbasis dua delay-line yang di-crossfade.
 * Pada dasarnya sampel dibaca ulang dengan kecepatan berbeda (efek Doppler kecil)
 * lalu dua head pembaca di-overlap dengan window segitiga supaya mulus.
 * Tempo lagu TIDAK berubah — hanya nadanya.
 */

/* global window */
window.PITCH_SHIFT_WORKLET_SRC = String.raw`
class PitchShiftProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      {
        name: "pitch",
        defaultValue: 1,
        minValue: 0.25,
        maxValue: 4,
        automationRate: "a-rate"
      }
    ];
  }

  constructor() {
    super();
    // Ukuran ring buffer (harus pangkat 2). 8192 @44.1kHz ≈ 186 ms.
    const N = 8192;
    this.N = N;
    this.mask = N - 1;
    this.bufL = new Float32Array(N);
    this.bufR = new Float32Array(N);
    this.w = 0;

    // Panjang grain / rentang delay maksimum. ~2205 sampel ≈ 50 ms @44.1kHz.
    this.D = 2205;
    this.d1 = 0;
  }

  process(inputs, outputs, params) {
    const output = outputs[0];
    if (!output || output.length === 0) return true;

    const input = inputs[0];
    const inL = input && input.length ? input[0] : null;
    const inR = input && input.length > 1 ? input[1] : inL;

    const outL = output[0];
    const outR = output.length > 1 ? output[1] : output[0];

    const n = outL.length;
    const bufL = this.bufL;
    const bufR = this.bufR;
    const N = this.N;
    const mask = this.mask;
    const D = this.D;
    const pArr = params.pitch;
    const pLen = pArr ? pArr.length : 0;

    let w = this.w;
    let d1 = this.d1;

    for (let i = 0; i < n; i++) {
      const p = pLen > 1 ? pArr[i] : (pLen === 1 ? pArr[0] : 1);
      const xL = inL ? inL[i] : 0;
      const xR = inR ? inR[i] : 0;

      // Tulis sampel input ke ring buffer.
      bufL[w] = xL;
      bufR[w] = xR;

      // Bypass bersih saat pitch ≈ 1 (tidak ada perubahan nada).
      if (p > 0.999 && p < 1.001) {
        outL[i] = xL;
        outR[i] = xR;
      } else {
        // Head kedua berada setengah rentang di depan head pertama.
        let d2 = d1 + D * 0.5;
        if (d2 >= D) d2 -= D;

        // Window segitiga: w1 + w2 selalu = 1 (bebas modulasi amplitudo).
        const w1 = 1 - Math.abs((2 * d1) / D - 1);
        const w2 = 1 - w1;

        // Posisi baca (delay) dengan interpolasi linear.
        const pos1 = w - d1;
        const pos2 = w - d2;

        const i1 = Math.floor(pos1);
        const f1 = pos1 - i1;
        const i2 = Math.floor(pos2);
        const f2 = pos2 - i2;

        const a1L = bufL[i1 & mask];
        const b1L = bufL[(i1 + 1) & mask];
        const s1L = a1L + (b1L - a1L) * f1;

        const a2L = bufL[i2 & mask];
        const b2L = bufL[(i2 + 1) & mask];
        const s2L = a2L + (b2L - a2L) * f2;

        const a1R = bufR[i1 & mask];
        const b1R = bufR[(i1 + 1) & mask];
        const s1R = a1R + (b1R - a1R) * f1;

        const a2R = bufR[i2 & mask];
        const b2R = bufR[(i2 + 1) & mask];
        const s2R = a2R + (b2R - a2R) * f2;

        outL[i] = s1L * w1 + s2L * w2;
        outR[i] = s1R * w1 + s2R * w2;
      }

      // Majukan pointer delay: laju perubahan = (1 - pitch) sampel per sampel.
      d1 += 1 - p;
      if (d1 >= D) d1 -= D;
      else if (d1 < 0) d1 += D;

      w = (w + 1) & mask;
    }

    this.w = w;
    this.d1 = d1;
    return true;
  }
}

registerProcessor("pitch-shift", PitchShiftProcessor);
`;
