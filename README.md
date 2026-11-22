# 🎤 Karaoke Studio

Aplikasi karaoke berbasis web untuk memutar lagu **MP3 / MP4** sambil:

- 🎙️ **Meredam suara vokalis** dari lagu aslinya (real-time) — slider pengaturan kuat lemahnya.
- 🎹 **Mengatur nada dasar (key)** lagu naik/turun **tanpa mengubah tempo**.
- 🔊 Volume master + bonus **reverb/echo** ala panggung karaoke.
- 🎼 **Mode AI (Demucs)** — menghilangkan vokal secara total untuk karaoke sejati.

Aplikasi punya **dua mode**:

| | Mode Cepat | Mode AI |
|---|---|---|
| Cara | *center-channel cancel* di browser | AI (Demucs) di server |
| Kecepatan | instan, real-time | 30 detik – 10 menit per lagu |
| Hasil vokal | berkurang (kadang tidak hilang) | benar-benar hilang |
| Internet | tidak perlu | tidak perlu (server lokal) |

> Mode cepat 100% di browser. Mode AI memproses lagu di **server lokal milikmu sendiri**.

---

## 🚀 Cara Menjalankan

### Mode Cepat (tanpa instalasi)

```bash
cd /home/kevin/public_html/karaoke
python3 -m http.server 8000
```

Buka 👉 `http://localhost:8000`

### Opsi AI

```bash
cd /home/kevin/public_html/karaoke
bash tools/setup.sh      # sekali saja — unduh Demucs + model AI (mohon sabar)
bash server/run.sh       # jalankan server
```

Buka 👉 `http://localhost:5000`

`setup.sh` otomatis mendeteksi apakah kamu punya GPU NVIDIA:

| Terdeteksi | Varian PyTorch | Ukuran |
|---|---|---|
| Tanpa GPU NVIDIA | **CPU-only** (default) | ± 2 GB |
| Ada GPU NVIDIA | **CUDA** (lebih cepat) | ± 5 GB |

Bisa dipaksa dengan `KARAOKE_TORCH=cpu bash tools/setup.sh` (atau `cuda`).

---

## 🎚️ Cara Pakai

1. Klik **Pilih Lagu (MP3 / MP4)** atau tarik file ke area layar.
2. Gunakan **Peredam Vokal**:
   - `Original` → vokal utuh.
   - `Vokal Tipis` → vokal dikecilkan separuh.
   - `Karaoke` → rekomendasi umum (85%).
   - `Vokal Hilang` → vokal diredam maksimal (100%).
3. Gunakan **Nada Dasar** untuk menyesuaikan key dengan suara kamu (−6 s/d +6 nada).
4. Atur **Volume** dan **Reverb** sesuai selera.

### Shortcut keyboard
| Tombol | Fungsi |
|---|---|
| `Space` | Play / Pause |
| `← / →` | Mundur / maju 5 detik |

---

## ⚙️ Cara Kerja

### 1. Peredam vokal (Center-Channel Cancel)
Lagu stereo umumnya menaruh vokal **di tengah** (sama besar di channel L & R),
sementara instrumen tersebar di kiri/kanan. Aplikasi mengambil komponen tengah
lalu menguranginya dari tiap channel:

```
center = (L + R) / 2
L' = L - amount * center
R' = R - amount * center
```

Tiga penyempurnaan penting agar hasilnya bukan sekadar "volume mengecil":

1. **Band-pass pada jalur cancel** (high-pass + low-pass 9 kHz) — hanya pita
   suara manusia yang diredam, sehingga **bass/kick tidak ikut hilang**.
   Besarnya high-pass diatur lewat slider **Proteksi Bass** (60–260 Hz):
   turunkan untuk meredam vokal lebih banyak, naikkan bila bass terasa hilang.
2. **Kompensasi volume halus** (`1 + 0.1 * amount`, maksimal 1,1×) — cukup
   menutup susut volume, **tanpa mendongkrak bass**.
3. **Limiter** pengaman agar tidak terjadi clipping.

### Alat bantu diagnosa: “🔎 Dengar yang Dihapus”

Tombol ini memutar **hanya pita tengah** yang sedang dihapus. Gunakan untuk
memastikan apakah suara vokal benar-benar berada di tengah:

- Jika kamu **mendengar vokal jelas** di mode ini → lagunya cocok, vokal akan hilang saat peredam dinaikkan.
- Jika yang terdengar **mayoritas instrumen** → vokal lagu itu tidak di tengah, sehingga teknik ini tidak bisa menghilangkannya.

Panel juga menampilkan **info file** (jumlah kanal & indikator stereo side/mid).

Hasil uji dengan sinyal sintetis (vokal 900 Hz & bass 90 Hz, keduanya di tengah):

| Komponen | Perendam 0% | Perendam 100% |
|---|---|---|
| Bass (90 Hz, tengah) | 0.200 | 0.320 (naik hanya 1,15×) |
| Vokal (900 Hz, tengah) | 0.200 | 0.016 (teredam ~92%) |
| Instrumen samping (260 Hz) | 0.250 | 0.176 |

> ⚠️ Teknik ini hanya bekerja pada bagian yang **benar-benar identik di kiri & kanan**.
> Pada lagu produksi modern (mis. *Bon Jovi – It's My Life*), vokal biasanya diberi
> reverb/harmonizer sehingga tersebar ke kiri-kanan — akibatnya vokal **hanya
> berkurang, tidak hilang total**, dan bass terasa lebih menonjol karena bagian
> tengah (vokal + instrumen mid) yang disusutkan. Ini keterbatasan mendasar
> metode *center-cancel* di browser, bukan bug.
>
> Jika lagu **mono**, vokal tidak bisa dipisahkan sama sekali — aplikasi akan
> menampilkan peringatan otomatis.
>
> **Solusi yang benar-benar bersih** hanyalah pemisahan pita suara dengan AI
> (**Demucs** / UVR) yang diproses di server — belum termasuk di versi ini.

### 2. Perubahan nada dasar (pitch shift)
Memakai **AudioWorklet** (`js/worklet-source.js`) dengan algoritma *granular delay-line*:
sampel dibaca ulang dengan kecepatan berbeda lalu dua pembaca di-crossfade dengan
window segitiga. Hasilnya nada berubah, **tempo tetap**. Saat nilai 0, processor
di-bypass penuh sehingga suara 100% original tanpa artefak.

---

## 📁 Struktur

```
karaoke/
├── index.html              # Struktur UI
├── css/styles.css          # Tampilan (tema gelap karaoke)
├── js/worklet-source.js    # Source AudioWorklet pitch shifter (string)
├── js/audio-engine.js      # Graph Web Audio: splitter, cancel, pitch, reverb
├── js/app.js               # Logika UI & interaksi
├── server/
│   ├── app.py              # Server Flask: API + sajikan halaman web
│   ├── run.sh              # Jalankan server
│   ├── uploads/            # Sementara (di-ignore)
│   └── separated/          # Hasil AI (di-ignore)
├── tools/
│   ├── setup.sh            # Pasang venv + Demucs + model
│   └── requirements.txt
├── colab/
│   └── Karaoke_Demucs.ipynb  # Notebook Google Colab (GPU gratis)
└── README.md
```

---

## 🎼 Mode AI (Demucs)

Pemisahan vokal dengan AI memakai model **htdemucs**. Hasilnya file `no_vocals.wav`
(musik tanpa vokal) yang bisa langsung diputar di aplikasi.

### Alur di aplikasi

1. Muat lagu seperti biasa (mode cepat).
2. Tekan **“🎼 Proses Karaoke (AI)”** di kartu *Mode AI*.
3. Tunggu progres (dengan GPU ± 30 detik, CPU ± 5–10 menit).
4. Aplikasi otomatis memutar hasil tanpa vokal. Tombol **Unduh Hasil** muncul untuk menyimpan file.

### Alternatif: Google Colab (GPU gratis, lebih cepat)

Buka `colab/Karaoke_Demucs.ipynb` di [colab.research.google.com](https://colab.research.google.com),
set runtime ke **GPU (T4)**, lalu jalankan sel dari atas ke bawah.

| | Demucs lokal | Colab gratis |
|---|---|---|
| Kecepatan | ± 5–10 mnt/lagu (CPU) | ± 30 detik/lagu |
| Privasi | 100% lokal | lagu diunggah ke Google |
| Biaya | gratis | gratis (versi gratis cukup) |

### Kebutuhan perangkat (Demucs lokal)

- **CPU**: 4 core+ (komputermu: i5-1035G7 ✅)
- **RAM**: minimal 4 GB bebas (punyamu ✅)
- **GPU**: opsional — hanya NVIDIA/CUDA yang mempercepat secara signifikan
- **Disk**: ± 2 GB untuk paket + model
- **Python**: 3.10–3.12

### ⏱️ Catatan performa

Pemrosesan berjalan di CPU tanpa GPU, jadi lambat tapi wajar:

| Hardware | Perkiraan waktu |
|---|---|
| CPU (i5-1035G7) | kira-kira **3× durasi lagu** — lagu 4 menit ≈ **12 menit** |
| GPU NVIDIA (CUDA) | kira-kira **0,1× durasi** — lagu 4 menit ≈ **25 detik** |

Sabar ya, dan jangan tutup terminal selama proses berjalan.

### 🧰 Troubleshooting

**`Demucs keluar dengan kode 1` / `ImportError: No module named 'torchcodec'`**
torchaudio versi baru membutuhkan `torchcodec` untuk **menyimpan** file. Sudah ditangani
oleh `tools/setup.sh`. Jika masih muncul, pasang ulang torchcodec dari index yang sesuai:
```bash
source .venv/bin/activate
pip install torchcodec --index-url https://download.pytorch.org/whl/cpu   # untuk CPU
pip install torchcodec                                                    # untuk CUDA
```

**`OSError: libnvrtc.so.13: cannot open shared object file`**
Ini terjadi bila `torchcodec` (versi CUDA) terpasang sementara `torch` sudah versi CPU —
keduanya harus satu varian. Perbaikan:
```bash
KARAOKE_TORCH=cpu bash tools/setup.sh
```
Script ini akan memasang `torch`, `torchaudio`, dan `torchcodec` **dari index yang sama**,
serta menghapus paket `nvidia-*` yang tidak terpakai.

**`Demucs belum terpasang`**
Jalankan `bash tools/setup.sh` (periksa output akhirnya — harus muncul “✅ Pemisahan & penyimpanan berfungsi”).

**Ingin hemat disk (dari ± 5 GB ke ± 2 GB)**
Cukup pakai varian CPU (otomatis bila tidak ada GPU NVIDIA):
```bash
KARAOKE_TORCH=cpu bash tools/setup.sh
```

**Error saat menyimpan file `.mp4`**
Ekstrak audionya dulu dengan ffmpeg agar lebih cepat & andal:
```bash
ffmpeg -i lagu.mp4 -vn -ac 2 -ar 44100 lagu.wav
```

---

## 💡 Roadmap / Ide Selanjutnya

- [x] Pemisahan vokal dengan AI (Demucs) untuk hasil lebih bersih.
- [ ] Input mikrofon + monitoring (duet dengan lagu).
- [ ] Tampilan lirik (.lrc) dengan sinkronisasi.
- [ ] Perekam hasil nyanyi.
- [ ] Playlist & antrean lagu.
- [ ] Paket jadi PWA agar bisa di-install di HP.

---

## 🌐 Kompatibilitas

Butuh browser modern yang mendukung **Web Audio API + AudioWorklet**:
Chrome, Edge, Firefox, Safari modern (versi terbaru).
