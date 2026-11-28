# 🎤 Karaoke Studio

Aplikasi karaoke berbasis web untuk memutar lagu **MP3 / MP4** sambil:

- 🎙️ **Meredam suara vokalis** dari lagu aslinya (real-time) — slider pengaturan kuat lemahnya.
- 🎹 **Mengatur nada dasar (key)** lagu naik/turun **tanpa mengubah tempo**.
- 🔊 Volume master + bonus **reverb/echo** ala panggung karaoke.
- 🎼 **Mode AI (Demucs)** — menghilangkan vokal secara total untuk karaoke sejati.
- 🎤 **Vokal Panduan** — tambahkan file vokal (mis. hasil AI) dan atur volumenya sendiri,
  untuk saat kamu butuh sedikit bantuan suara saat menyanyi.
- 📚 **Daftar Lagu (Library)** — tiap lagu yang diproses AI **tersimpan otomatis**,
  jadi bisa diputar ulang kapan saja tanpa upload & tanpa menunggu proses lagi.
- 🔗 **Proses dari YouTube** — tempel link YouTube untuk mengunduh audionya,
  memisahkan vokal dengan AI, lalu menyimpan hasilnya di **Daftar Lagu**.
  Video tidak diunduh; tersedia tautan untuk membuka sumber di YouTube.
- 📝 **Lirik Sinkron Otomatis** — saat pemisahan vokal AI selesai, lirik
  otomatis diambil dari **LRCLIB** (`.lrc` resmi) atau dibuat dengan AI
  (**faster-whisper**), lalu ditampilkan sinkron sesuai waktu lagu (klik baris
  untuk melompat ke bagian tersebut).
- 🧭 **Tampilan ringkas** — player di kiri, fitur di tab **Kontrol**, **Mode AI**,
   dan **Library** di kanan. Tema terang/gelap dan visualizer bisa diubah;
   pilihan tema serta visualizer tersimpan di browser.
- 🔎 **Pencarian Library** — cari lagu berdasarkan judul atau nama file asal.

Aplikasi punya **dua mode**:

| | Mode Cepat | Mode AI |
|---|---|---|
| Cara | *center-channel cancel* di browser | AI (Demucs) di server |
| Kecepatan | instan, real-time | 30 detik – 10 menit per lagu |
| Hasil vokal | berkurang (kadang tidak hilang) | benar-benar hilang |
| Internet | tidak perlu | tidak perlu (server lokal) |

> Mode cepat 100% di browser. Mode AI memproses lagu di **server lokal milikmu sendiri**.

> 🔗 **Fitur YouTube** (bagian dari Mode AI) perlu server menyala **dan koneksi
> internet** (untuk mengunduh audio dari YouTube). Setelah terunduh, seluruh
> pemisahan tetap diproses di server lokal milikmu.

---

## 🚀 Cara Menjalankan

### 🪟 Windows (paling mudah — pakai file `.bat`)

Prasyarat: [Python 3.10–3.12](https://www.python.org/downloads/) terpasang
**dan** opsi *“Add Python to PATH”* dicentang saat memasang.

| Tujuan | Klik dua kali | Atau lewat terminal |
|---|---|---|
| **Mode Cepat** (tanpa instalasi) | `start.bat` | `start.bat` |
| **Mode AI** — pasang sekali saja | `tools\setup.bat` | `tools\setup.bat` |
| **Mode AI** — jalankan server | `server\run.bat` | `server\run.bat` |

- `start.bat` → buka 👉 `http://localhost:8000`
- `server\run.bat` → buka 👉 `http://localhost:5000`

Setup Windows otomatis memilih PyTorch CUDA bila GPU NVIDIA terdeteksi. Jika
virtualenv masih memakai build CPU, jalankan `tools\setup.bat` lagi untuk
memasang wheel CUDA dan melihat hasil pemeriksaannya.

> **Catatan Python 3.13+**: Demucs baru diuji sampai Python 3.12. Jika
> `tools\setup.bat` gagal memasang `torch`/`demucs`, pasang Python 3.11 dari
> python.org lalu jalankan `tools\setup.bat` lagi.

### 🐧 Linux / macOS

**Mode Cepat (tanpa instalasi)**

```bash
cd /home/kevin/public_html/karaoke
python3 -m http.server 8000
```

Buka 👉 `http://localhost:8000`

**Opsi AI**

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
5. Butuh sedikit bantuan vokal? Buka kartu **Vokal Panduan** → **🎙️ Pilih file Vokal**,
   lalu naikkan **Volume Vokal** seperlunya (0% = vokal senyap).
6. Gunakan tab **Kontrol**, **Mode AI**, dan **Library** di panel kanan. Tema dan
   visualizer dapat diubah dari tombolnya; pilihan tersebut diingat di browser.
7. Lagu hasil AI ada di tab **Library**. Cari berdasarkan judul atau nama file,
   lalu klik **▶** untuk memutar tanpa proses ulang.
8. Punya link YouTube? Buka tab **Mode AI**, tempel link, lalu pilih
   **🎬 Proses dari YouTube**. Server mengunduh audio saja, memisahkan vokal,
   dan menyimpannya ke Library. Untuk melihat sumber videonya, gunakan
   **Tonton di YouTube** di kontrol player.

> 💡 Cara tercepat: **pilih/tarik dua file sekaligus** (lagu karaoke + file vokal) ke area lagu.
> Aplikasi otomatis mengenali mana yang lagu dan mana yang vokal (nama berisi `vocals`).

### Tampilan player

Player berada di sisi kiri pada layar lebar. Di bawah toolbar terdapat kontrol
Visualizer, Lirik, LRC, Edit, dan tautan sumber YouTube bila lagu berasal dari
YouTube. Di layar sempit, player dan panel fitur tersusun vertikal.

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
> Untuk pemisahan vokal yang lebih bersih, gunakan **Mode AI (Demucs)** yang
> tersedia pada server lokal.

### 2. Perubahan nada dasar (pitch shift)
Memakai **AudioWorklet** (`js/worklet-source.js`) dengan algoritma *granular delay-line*:
sampel dibaca ulang dengan kecepatan berbeda lalu dua pembaca di-crossfade dengan
window segitiga. Hasilnya nada berubah, **tempo tetap**. Saat nilai 0, processor
di-bypass penuh sehingga suara 100% original tanpa artefak.

### 3. Vokal panduan (bantuan vokal)

Hasil pemisahan AI sebenarnya terdiri dari **dua file**: `no_vocals` (musik) dan
`vocals` (suara vokal saja). Kamu bisa memuat keduanya sekaligus di aplikasi:

- **Lagu utama** = file `no_vocals` (atau lagu biasa).
- **Vokal panduan** = file `vocals`, dimasukkan ke kartu **Vokal Panduan**
  (tombol 🎙️ atau pilih dua file sekaligus).

Cara kerjanya:

- File vokal **tidak** melewati peredam center-cancel — jadi vokal tetap utuh
  walaupun lagu utama sedang diredam.
- Sinyalnya tetap melewati **pitch-shift**, **limiter**, dan **volume master**,
  sehingga perubahan nada dasar ikut berlaku pada vokal (tetap selaras dengan musik).
- Vokal **disinkronkan** dengan lagu utama (koreksi selisih otomatis tiap 300 ms,
  toleransi ±80 ms), jadi play / pause / geser posisi selalu bersama.
- Slider **Volume Vokal** mengatur bantuan vokal: `0%` = senyap total (karaoke
  murni), naikkan sedikit bila kamu kehilangan nada/melodi.

> Bila durasi file vokal berbeda jauh dari lagu utama, aplikasi menampilkan
> peringatan — biasanya pertanda file vokal bukan pasangan lagu tersebut.

---

## 📁 Struktur

```
karaoke/
├── index.html              # Struktur UI
├── start.bat               # 🪟 Mode cepat (Windows)
├── css/styles.css          # Tampilan, layout player, tema terang/gelap
├── js/worklet-source.js    # Source AudioWorklet pitch shifter (string)
├── js/audio-engine.js      # Graph Web Audio: splitter, cancel, pitch, reverb
├── js/app.js               # Logika UI & interaksi
├── server/
│   ├── app.py              # Server Flask: API + sajikan halaman web
│   ├── run.sh / run.bat    # Jalankan server (Linux / Windows)
│   ├── uploads/            # Sementara (di-ignore)
│   ├── separated/          # Hasil mentah Demucs (di-ignore, auto-dibersihkan)
│   └── library/            # 📚 Lagu hasil AI yang tersimpan (di-ignore)
├── tools/
│   ├── setup.sh / setup.bat      # Pasang venv + Demucs + model
│   ├── requirements.txt
│   ├── karaoke_audio_patch.py    # I/O audio via soundfile (tanpa torchcodec/FFmpeg)
│   ├── demucs_runner.py          # Jalankan Demucs dengan patch di atas
│   ├── lyrics_generator.py       # Ambil lirik LRCLIB & fallback AI faster-whisper
│   └── verify_audio.py           # Verifikasi cepat setelah setup
├── colab/
│   └── Karaoke_Demucs.ipynb  # Notebook Google Colab (GPU gratis)
└── README.md
```

---

## 🐳 Deploy dengan Docker

Aplikasi siap dijalankan di container Docker. Kebutuhan minimal: Docker Engine 20.10+.

```bash
docker-compose up -d        # Jalankan server AI
docker-compose ps           # Cek status container
docker-compose logs -f      # Lihat log real-time
```

**Volume persisten:**
- `./server/uploads` → temporary uploads (di-container)
- `./server/separated` → hasil mentah Demucs (di-container)
- `./server/library` → lagu hasil AI yang tersimpan (di-container)

**Ports:**
- `5000` → Flask server (API + halaman web)

**Health Check:**
Server melakukan health check setiap 30 detik ke `/api/status`. Jika gagal 3x berturut-turut, container akan di-restart.

**Restart Policy:**
`unless-stopped` — container akan tetap jalan kecuali dimatikan manual.

**Kebutuhan Docker:**
- Disk: ± 2 GB (model AI) + ruang temp untuk proses
- RAM: minimal 2 GB bebas
- CPU: 2 core+ untuk proses AI

**Troubleshooting Docker:**

```
docker-compose down         # Stop & hapus container
docker-compose up --build   # Rebuild image
docker-compose restart      # Restart container
```

Jika perlu akses shell di container:

```bash
docker-compose exec karaoke bash
```

---

## 🎼 Mode AI (Demucs)

Pemisahan vokal dengan AI memakai model **htdemucs**. Hasilnya file `no_vocals.wav`
(musik tanpa vokal) yang bisa langsung diputar di aplikasi.

### Alur di aplikasi

1. Muat lagu seperti biasa (mode cepat).
2. Buka tab **Mode AI**, lalu tekan **“🎼 Proses Karaoke (AI)”**.
3. Tunggu progres (dengan GPU ± 30 detik, CPU ± 5–10 menit). Setelah pemisahan vokal selesai, server otomatis membuat lirik sinkron (`LRCLIB` / `faster-whisper`).
4. Aplikasi otomatis memutar hasil tanpa vokal, **sekaligus memuat file vokalnya
   sebagai Vokal Panduan** dan menampilkan **lirik sinkron** di layar — tinggal
   naikkan slider **Volume Vokal** bila perlu bantuan suara.
5. Hasilnya **otomatis masuk ke Daftar Lagu** dan tersimpan di disk, jadi lain kali
   cukup klik **▶** di daftar — tidak perlu upload & proses ulang.
6. Tombol **⬇️ Unduh Hasil** dan **⬇️ Unduh Vokal** muncul untuk menyimpan kedua file.

### 📚 Daftar Lagu (Library)

Setiap lagu yang selesai diproses AI disimpan permanen di `server/library/<id>/`:

```
server/library/
├── index.json            # daftar lagu (judul, tanggal, nama file)
└── <id>/
    ├── karaoke.wav       # musik tanpa vokal
    ├── vocals.wav        # suara vokal saja
    └── lyrics.json       # lirik sinkron (timestamp per baris / kata)
```

Di kartu **Daftar Lagu** kamu bisa:

| Aksi | Cara |
|---|---|
| Putar ulang | klik **▶** pada lagu |
| Buat / perbarui lirik | klik **📝** (ambil dari LRCLIB atau transkripsi AI) |
| Ubah judul | klik **✏️** (berguna untuk hasil lama yang namanya masih berupa kode) |
| Hapus dari daftar | klik **🗑** (file di disk ikut terhapus) |
| Segarkan daftar | klik **🔄 Segarkan Daftar** |

Kolom pencarian memfilter lagu berdasarkan judul atau nama file asal. Filter
hanya berlaku pada daftar di browser dan tidak mengubah file Library.

### 🎤 Lirik Sinkron (LRCLIB + Whisper)

Lirik dibuat otomatis saat proses pemisahan AI (atau lewat tombol **📝** di Daftar Lagu) dengan dua tahap:

1. **LRCLIB (prioritas)** — mencari lirik `.lrc` sinkron berdasarkan judul dan durasi lagu secara gratis (butuh internet).
2. **AI Whisper (fallback)** — jika lagu tidak ditemukan di LRCLIB atau server sedang offline, `tools/lyrics_generator.py` mentranskripsi stem `vocals.wav` memakai **faster-whisper** (model default `small`, bisa diubah lewat environment variable `WHISPER_MODEL`).

Saat lagu diputar, lirik tampil di layar utama dengan *auto-scroll* dan sorotan baris/kata aktif. Klik baris lirik mana saja untuk melompat ke waktu tersebut, atau klik **🎤 Lirik** pada card **Tampilan & lirik** untuk menampilkan/menyembunyikan lirik.

- Library **bertahan** walau server dimatikan/PC restart — tidak perlu proses ulang.
- Saat server dinyalakan, hasil lama di `server/separated/` ikut diimpor otomatis.
- Library butuh **server AI menyala**. Tanpa server, aplikasi tetap jalan untuk
  mode cepat + Vokal Panduan dari file lokal.

### 🔗 Proses dari YouTube

Tidak punya file lagunya? Cukup tempel link YouTube-nya:

1. Buka tab **Mode AI**.
2. Tempel link YouTube di kolom **link YouTube** (mis. `https://youtu.be/...`).
3. Klik **🎬 Proses dari YouTube**, lalu tunggu.

Alurnya: server mengunduh **audio saja** dari YouTube (memakai **yt-dlp**),
mengubahnya ke WAV (memakai **ffmpeg**), memisahkan vokal dengan AI, lalu
**menyimpan hasilnya ke Daftar Lagu secara otomatis**. File video YouTube tidak
diunduh atau di-embed. Judul dan ID video sumber disimpan; klik **Tonton di
YouTube** di bawah player untuk membuka video aslinya di tab baru.

> Fitur ini butuh **yt-dlp** (ikut terpasang oleh `tools/setup.sh` / `tools\setup.bat`)
> dan program **ffmpeg** di sistem. Bila ffmpeg belum ada, tombol YouTube tidak
> aktif, tetapi sisa aplikasi tetap berjalan normal. Cara memasang ffmpeg:
>
> - Windows: `winget install Gyan.FFmpeg` (atau unduh dari [ffmpeg.org](https://ffmpeg.org/download.html))
> - Linux: `sudo apt install ffmpeg`

### Alternatif: Google Colab (GPU gratis, lebih cepat)

Buka `colab/Karaoke_Demucs.ipynb` di [colab.research.google.com](https://colab.research.google.com),
set runtime ke **GPU (T4)**, lalu jalankan sel dari atas ke bawah.
Notebook menghasilkan **dua file**: `karaoke-<lagu>.wav` (tanpa vokal) dan
`vocals-<lagu>.wav` (vokal saja).

**Memakai hasil Colab (dua file):** buka Karaoke Studio, lalu pilih/tarik **kedua file
sekaligus** ke area lagu — aplikasi otomatis memakai file `vocals-*` sebagai Vokal Panduan.
Atau: pilih file `karaoke-*` dulu, lalu tekan **🎙️ Pilih file Vokal** dan pilih file `vocals-*`.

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
- **Python**: 3.10–3.12 (disarankan); 3.13 biasanya jalan

Untuk fitur **Proses dari YouTube** saja, tambahan:

- **yt-dlp** — ikut terpasang otomatis lewat `tools/setup.sh` / `tools\setup.bat`.
- **ffmpeg** — program sistem, dipakai mengubah audio YouTube ke WAV.
   Tanpa ini tombol YouTube tidak aktif.

> **I/O audio tanpa FFmpeg.** `torchaudio` versi baru memakai *torchcodec* yang
> membutuhkan pustaka FFmpeg — sering tidak ada di Windows. Karena itu aplikasi ini
> memakai **soundfile** (libsndfile sudah ikut di dalam paketnya) lewat
> `tools/karaoke_audio_patch.py`, jadi **tidak perlu memasang FFmpeg sama sekali**.
> Didukung: WAV, FLAC, OGG, MP3. Untuk MP4/M4A tetap perlu konversi ke WAV dulu (lihat troubleshoot).

### ⏱️ Catatan performa

Pemrosesan berjalan di CPU tanpa GPU, jadi lambat tapi wajar:

| Hardware | Perkiraan waktu |
|---|---|
| CPU (i5-1035G7) | kira-kira **3× durasi lagu** — lagu 4 menit ≈ **12 menit** |
| GPU NVIDIA (CUDA) | kira-kira **0,1× durasi** — lagu 4 menit ≈ **25 detik** |

Sabar ya, dan jangan tutup terminal selama proses berjalan.

### 🧰 Troubleshooting

**`OSError: Could not load this library: ...torchcodec...\libtorchcodec_core4.dll`**
Ini terjadi bila I/O audio memakai `torchcodec`, yang butuh pustaka FFmpeg.
Aplikasi ini **sudah menghindarinya**: Demucs dijalankan lewat
`tools/demucs_runner.py` yang mengaktifkan `tools/karaoke_audio_patch.py`
(pakai **soundfile** untuk baca/tulis audio). Pastikan `soundfile` terpasang:
```bash
source .venv/bin/activate
pip install soundfile          # Windows:  .venv\Scripts\pip install soundfile
python tools/verify_audio.py   # harus muncul “OK - pemisahan & penyimpanan audio berfungsi.”
```

**`OSError: libnvrtc.so.13: cannot open shared object file`**
Ini terjadi bila `torchcodec` (versi CUDA) terpasang sementara `torch` sudah versi CPU —
keduanya harus satu varian. Perbaikan:
```bash
KARAOKE_TORCH=cpu bash tools/setup.sh
```
Script ini akan memasang `torch` dan `torchaudio` **dari index yang sama**,
serta menghapus paket `nvidia-*` yang tidak terpakai.

**`Demucs belum terpasang`**
Jalankan `bash tools/setup.sh` (Windows: `tools\setup.bat`). Periksa output akhirnya —
harus muncul “OK - pemisahan & penyimpanan audio berfungsi.”

**`'python3' is not recognized` (Windows)**
Di Windows perintahnya `python`, bukan `python3`. Cukup pakai file `.bat`:
`start.bat` (mode cepat), `tools\setup.bat` (pasang AI), `server\run.bat` (jalankan).

**Ingin hemat disk (dari ± 5 GB ke ± 2 GB)**
Cukup pakai varian CPU (otomatis bila tidak ada GPU NVIDIA):
```bash
KARAOKE_TORCH=cpu bash tools/setup.sh
```

**Error saat memuat/menyimpan file `.mp4` / `.m4a`**
libsndfile tidak mendukung MP4/M4A. Ekstrak audionya dulu dengan ffmpeg
(jika sudah ada) agar lebih cepat & andal:
```bash
ffmpeg -i lagu.mp4 -vn -ac 2 -ar 44100 lagu.wav
```

**Tombol “🎬 Proses dari YouTube” abu-abu / tidak aktif**
Fitur ini butuh **yt-dlp** dan **ffmpeg** di server. Pastikan keduanya terpasang:
```bash
source .venv/bin/activate
pip install yt-dlp             # Windows: .venv\Scripts\pip install yt-dlp
ffmpeg -version               # harus tampil versi; bila tidak ada, pasang ffmpeg
```
Setelah terpasang, muat ulang halaman. Status di kartu Mode AI akan berubah jadi
aktif. Cek juga `http://localhost:5000/api/status` — nilai `youtube` harus `true`.

**`Gagal mengunduh dari YouTube: ...`**
Biasanya karena link tidak valid, video privat/berbayar, atau `yt-dlp` sudah usang.
Perbarui dengan `pip install -U yt-dlp`. Untuk video yang butuh login, fitur ini
tidak didukung (tanpa cookie).

---

## 💡 Roadmap / Ide Selanjutnya

- [x] Pemisahan vokal dengan AI (Demucs) untuk hasil lebih bersih.
- [x] Daftar lagu (Library) tersimpan otomatis + vokal panduan (bantuan suara).
- [x] Proses lagu langsung dari link YouTube (unduh → pisah → simpan ke Daftar Lagu).
- [ ] Input mikrofon + monitoring (duet dengan lagu).
- [x] Tampilan lirik (.lrc) dengan sinkronisasi.
- [ ] Perekam hasil nyanyi.
- [ ] Playlist & antrean lagu.
- [ ] Paket jadi PWA agar bisa di-install di HP.

---

## 🌐 Kompatibilitas

Butuh browser modern yang mendukung **Web Audio API + AudioWorklet**:
Chrome, Edge, Firefox, Safari modern (versi terbaru).
