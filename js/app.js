/**
 * app.js — menghubungkan UI dengan KaraokeEngine.
 */

/* global window, document, KaraokeEngine */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);

  const video = $("video");
  const canvas = $("viz");
  const vizToggleBtn = $("vizToggleBtn");
  const youtubeSourceLink = $("youtubeSourceLink");
  const placeholder = $("placeholder");
  const dropZone = $("dropZone");
  const fileInput = $("fileInput");
  const loadBtn = $("loadBtn");
  const themeToggleBtn = $("themeToggleBtn");
  const themeIcon = $("themeIcon");
  const themeLabel = $("themeLabel");
  const youtubeBtn = $("youtubeBtn");
  const youtubeUrl = $("youtubeUrl");
  const aiLanguage = $("aiLanguage");
  const playBtn = $("playBtn");
  const playIconShape = $("playIconShape");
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
  const aiVocalDownload = $("aiVocalDownload");
  const aiStatus = $("aiStatus");
  const aiBar = $("aiBar");
  const aiProgressWrap = $("aiProgressWrap");
  const guide = $("vocalTrack");
  const guideBtn = $("guideBtn");
  const guideClearBtn = $("guideClearBtn");
  const guideFileInput = $("guideFileInput");
  const guideVol = $("guideVol");
  const guideVolVal = $("guideVolVal");
  const guideStatus = $("guideStatus");
  const libraryList = $("libraryList");
  const librarySearch = $("librarySearch");
  const libraryRefresh = $("libraryRefresh");
  const libraryStatus = $("libraryStatus");
  const lyricsOverlay = $("lyricsOverlay");
  const lyricsLines = $("lyricsLines");
  const lyricsToggleBtn = $("lyricsToggleBtn");
  const lrcUploadBtn = $("lrcUploadBtn");
  const lrcFileInput = $("lrcFileInput");
  const lyricsEditBtn = $("lyricsEditBtn");
  const lyricsModal = $("lyricsModal");
  const lyricsModalClose = $("lyricsModalClose");
  const lyricsModalCancel = $("lyricsModalCancel");
  const lyricsModalSave = $("lyricsModalSave");
  const lyricsEditorText = $("lyricsEditorText");
  const lrcInsertTimeBtn = $("lrcInsertTimeBtn");
  const lrcShiftBackBtn = $("lrcShiftBackBtn");
  const lrcShiftFwdBtn = $("lrcShiftFwdBtn");
  const tabButtons = Array.from(document.querySelectorAll(".tab-button"));
  const tabPanels = Array.from(document.querySelectorAll("[data-tab-panel]"));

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
  let guideUrl = null;   // object URL file vokal (bila dipilih dari disk)
  let guideReady = false;
  let guideName = "";
  let guideDriftWarned = false;
  let pendingGuideFile = null;  // file vokal yang menunggu lagu utama selesai dimuat
  let libraryItems = [];
  let activeLibraryId = null;
  let youtubeReady = false;   // server bisa memproses link YouTube (yt-dlp + ffmpeg)
  let lyricsReady = false;    // server mendukung pembuatan lirik AI (faster-whisper)
  let lyricsData = null;      // { lines: [{ start, end, text, words }] }
  let lyricsVisible = true;
  let activeLineIdx = -1;
  let visualizerEnabled = true;
  try { visualizerEnabled = localStorage.getItem("karaokeVisualizer") !== "off"; } catch (_) { /* storage may be unavailable */ }
  let currentTheme = "light";
  try { currentTheme = localStorage.getItem("karaokeTheme") === "dark" ? "dark" : "light"; } catch (_) { /* storage may be unavailable */ }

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

  function setPlayButtonPlaying(playing) {
    playIconShape.setAttribute("d", playing ? "M6 5h4v14H6zM14 5h4v14h-4z" : "M8 5v14l11-7z");
    playBtn.setAttribute("aria-label", playing ? "Pause" : "Play");
  }

  function setTheme(theme, persist = true) {
    currentTheme = theme === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = currentTheme;
    const isDark = currentTheme === "dark";
    themeIcon.textContent = isDark ? "☀" : "☾";
    themeLabel.textContent = isDark ? "Terang" : "Gelap";
    themeToggleBtn.setAttribute("aria-pressed", String(isDark));
    themeToggleBtn.setAttribute("aria-label", isDark ? "Ganti ke tema terang" : "Ganti ke tema gelap");
    themeToggleBtn.title = isDark ? "Ganti ke tema terang" : "Ganti ke tema gelap";
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.content = isDark ? "#17201d" : "#f4f7f7";
    if (persist) {
      try { localStorage.setItem("karaokeTheme", currentTheme); } catch (_) { /* storage may be unavailable */ }
    }
  }

  themeToggleBtn.addEventListener("click", () => {
    setTheme(currentTheme === "dark" ? "light" : "dark");
  });
  setTheme(currentTheme, false);

  function activateTab(name) {
    tabButtons.forEach((button) => {
      const active = button.dataset.tab === name;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
    });
    tabPanels.forEach((panel) => {
      panel.hidden = panel.dataset.tabPanel !== name;
    });
  }

  tabButtons.forEach((button) => {
    button.addEventListener("click", () => activateTab(button.dataset.tab));
  });
  activateTab("controls");

  function setVisualizerEnabled(enabled) {
    visualizerEnabled = enabled;
    canvas.hidden = !enabled;
    placeholder.classList.toggle("viz-off", !enabled);
    vizToggleBtn.setAttribute("aria-pressed", String(enabled));
    vizToggleBtn.title = enabled ? "Matikan animasi musik" : "Nyalakan animasi musik";
    try { localStorage.setItem("karaokeVisualizer", enabled ? "on" : "off"); } catch (_) { /* storage may be unavailable */ }
    if (enabled) resizeCanvas();
  }

  vizToggleBtn.addEventListener("click", () => setVisualizerEnabled(!visualizerEnabled));

  function setYoutubeSource(videoId) {
    const nextId = /^[\w-]{11}$/.test(videoId || "") ? videoId : "";
    youtubeSourceLink.hidden = !nextId;
    if (nextId) {
      youtubeSourceLink.href = "https://www.youtube.com/watch?v=" + encodeURIComponent(nextId);
    } else {
      youtubeSourceLink.removeAttribute("href");
    }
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

  async function loadFile(file, guideFile) {
    if (!file) return;
    setYoutubeSource("");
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
    if (aiVocalDownload) aiVocalDownload.hidden = true;
    aiSticky = false;
    markLibraryActive(null);
    refreshAiButton();

    // Lagu utama berganti → file vokal & lirik lama tidak lagi cocok.
    clearGuide();
    clearLyrics();
    if (guideFile) pendingGuideFile = guideFile;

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
    if (lrcUploadBtn) lrcUploadBtn.hidden = false;
    if (lyricsEditBtn) lyricsEditBtn.hidden = false;
    resizeCanvas();
    await ensureEngine();

    try {
      await video.play();
    } catch (_) {
      /* Autoplay bisa diblokir; pengguna tinggal tekan Play. */
    }

    // Deteksi kalau lagunya mono (berjalan di latar, tidak menghambat playback).
    analyzeStereo(file);

    // Bila ikut terpilih sekaligus, pasang file vokal panduan setelah lagu utama.
    if (pendingGuideFile) {
      const gf = pendingGuideFile;
      pendingGuideFile = null;
      loadGuideFile(gf);
    }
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

  // ---------- Vokal Panduan (bantuan vokal) ----------

  /** Perkirakan nama file vokal (stem "vocals"), bukan lagu utuh. */
  function looksLikeGuideVocal(name) {
    const n = String(name).toLowerCase();
    if (/no[ _-]?vocals|instrumental|karaoke|minus[ _-]?one/.test(n)) return false;
    return /vocals?|vokal|acapella|a\s?cappella/.test(n);
  }

  async function loadGuideFile(file) {
    if (!file) return;
    const isAudio =
      (file.type && file.type.startsWith("audio/")) ||
      /\.(mp3|m4a|aac|wav|ogg|flac|opus)$/i.test(file.name);
    if (!isAudio) {
      alert("File vokal harus berupa audio (WAV / MP3 / M4A / FLAC).");
      return;
    }
    if (guideUrl) { URL.revokeObjectURL(guideUrl); guideUrl = null; }
    guideUrl = URL.createObjectURL(file);
    await startGuide(guideUrl, file.name);
  }

  /** Pakai URL langsung (mis. hasil AI dari server). */
  async function loadGuideUrl(url, name) {
    if (guideUrl) { URL.revokeObjectURL(guideUrl); guideUrl = null; }
    await startGuide(url, name);
  }

  async function startGuide(src, name) {
    guide.src = src;
    guide.load();
    guideName = name || "vokal";
    guideDriftWarned = false;
    if (!hasMedia) {
      guideReady = false;
      guideVol.disabled = true;
      guideStatus.textContent =
        "File vokal terpasang (" + guideName + "). Pilih lagu utama dulu supaya bisa diputar bersama.";
      return;
    }
    await ensureEngine();
    await engine.attachGuide(guide);
    engine.setGuideVolume(Number(guideVol.value) / 100);
    guideVol.disabled = false;
    guideClearBtn.hidden = false;
    guideReady = true;
    syncGuide(true);
    if (!video.paused) { try { await guide.play(); } catch (_) { /* noop */ } }
    guideStatus.innerHTML =
      "✅ Vokal panduan: <strong>" + escapeHtml(guideName) + "</strong>. " +
      "Atur <em>Volume Vokal</em> di atas (0% = vokal senyap).";
  }

  function clearGuide() {
    if (guideReady || guide.src) {
      try { guide.pause(); } catch (_) { /* noop */ }
      engineerDetachGuide();
      guide.removeAttribute("src");
      try { guide.load(); } catch (_) { /* noop */ }
    }
    if (guideUrl) { URL.revokeObjectURL(guideUrl); guideUrl = null; }
    guideReady = false;
    guideName = "";
    guideClearBtn.hidden = true;
    guideVol.disabled = true;
    guideStatus.textContent = "Belum ada file vokal.";
  }

  function engineerDetachGuide() {
    try { engine.detachGuide(); } catch (_) { /* noop */ }
  }

  /** Samakan posisi vokal dengan lagu utama. */
  function syncGuide(force) {
    if (!guideReady) return;
    const t = video.currentTime || 0;
    const drift = Math.abs((guide.currentTime || 0) - t);
    if (!force && drift < 0.08) return;
    if (drift > 0.5 && !force && !guideDriftWarned) {
      guideDriftWarned = true;
      setTimeout(() => { guideDriftWarned = false; }, 3000);
    }
    let target = t;
    if (isFinite(guide.duration) && guide.duration > 0) target = Math.min(t, guide.duration);
    try { guide.currentTime = target; } catch (_) { /* metadata belum siap */ }
  }

  function toastGuide(msg) {
    guideStatus.innerHTML = msg;
  }

  // Deteksi ketidakcocokan durasi (pertanda file vokal bukan pasangan lagu ini).
  function checkGuideMatch() {
    if (!guideReady) return;
    if (!isFinite(guide.duration) || !isFinite(video.duration)) return;
    // ensureEngine terpasang bila sudah diputar; cek hanya setelah keduanya siap.
    const diff = Math.abs(guide.duration - video.duration);
    if (diff > 1.5) {
      toastGuide(
        "⚠️ Durasi vokal (" + fmtTime(guide.duration) + ") berbeda jauh dari lagu (" +
        fmtTime(video.duration) + "). Pastikan file vokal berasal dari lagu yang sama."
      );
    }
  }

  // Koreksi drift berkala saat diputar. Ikut mengoreksi status play/pause.
  setInterval(() => {
    if (!guideReady) return;
    if (video.paused) {
      if (!guide.paused) guide.pause();
      return;
    }
    if (guide.paused) { try { guide.play(); } catch (_) { /* noop */ } }
    syncGuide(false);
    if (guide.playbackRate !== video.playbackRate) guide.playbackRate = video.playbackRate;
  }, 300);

  guideBtn.addEventListener("click", () => guideFileInput.click());
  guideFileInput.addEventListener("change", () => {
    const f = guideFileInput.files && guideFileInput.files[0];
    guideFileInput.value = "";
    if (f) loadGuideFile(f);
  });
  guideClearBtn.addEventListener("click", () => clearGuide());
  guideVol.addEventListener("input", () => {
    const v = Number(guideVol.value);
    guideVolVal.textContent = v + "%";
    engine.setGuideVolume(v / 100);
  });
  guide.addEventListener("loadedmetadata", checkGuideMatch);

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

  function looksLikeLrcFile(file) {
    return !!file && /\.lrc$/i.test(file.name || "");
  }

  /** Muat 1 atau beberapa file: pisahkan lagu utama, vokal panduan, dan file .lrc. */
  async function loadFromFiles(files) {
    const list = Array.from(files || []);
    if (!list.length) return;

    const lrcFile = list.find(looksLikeLrcFile);
    const mediaList = list.filter((f) => f !== lrcFile);

    if (!mediaList.length && lrcFile) {
      if (!hasMedia) {
        alert("Pilih atau muat lagu terlebih dahulu sebelum memuat file LRC.");
        return;
      }
      await loadLrcFile(lrcFile);
      return;
    }

    if (mediaList.length === 1) {
      await loadFile(mediaList[0]);
    } else if (mediaList.length > 1) {
      const guideFile = mediaList.find((f) => looksLikeGuideVocal(f.name));
      const mainFile = mediaList.find((f) => f !== guideFile) || mediaList[0];
      await loadFile(mainFile, guideFile);
    }

    if (lrcFile) {
      await loadLrcFile(lrcFile);
    }
  }

  fileInput.addEventListener("change", () => {
    loadFromFiles(fileInput.files);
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
    if (dt && dt.files && dt.files.length) loadFromFiles(dt.files);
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
    setPlayButtonPlaying(true);
    if (guideReady) {
      syncGuide(false);
      guide.playbackRate = video.playbackRate;
      guide.play().catch(() => { /* noop */ });
    }
  });
  video.addEventListener("pause", () => {
    setPlayButtonPlaying(false);
    if (guideReady && !guide.paused) guide.pause();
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
    syncGuide(false);
    syncLyrics(video.currentTime);
  });

  video.addEventListener("seeked", () => {
    syncGuide(true);
    syncLyrics(video.currentTime);
  });
  video.addEventListener("ratechange", () => {
    if (guideReady) guide.playbackRate = video.playbackRate;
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
    syncGuide(true);
  });

  video.addEventListener("ended", () => {
    setPlayButtonPlaying(false);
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

  // ---------- Lirik Sinkron ----------

  function clearLyrics() {
    lyricsData = null;
    activeLineIdx = -1;
    if (lyricsLines) lyricsLines.innerHTML = "";
    if (lyricsOverlay) {
      lyricsOverlay.hidden = true;
      lyricsOverlay.classList.remove("is-video-mode");
    }
    if (lyricsToggleBtn) lyricsToggleBtn.hidden = true;
  }

  function updateLyricsVisibility() {
    const hasLines = !!(lyricsData && Array.isArray(lyricsData.lines) && lyricsData.lines.length);
    if (lyricsToggleBtn) {
      lyricsToggleBtn.hidden = !hasLines;
      lyricsToggleBtn.classList.toggle("is-active", lyricsVisible);
      lyricsToggleBtn.setAttribute("aria-pressed", lyricsVisible ? "true" : "false");
    }
    if (lyricsOverlay) {
      lyricsOverlay.hidden = !hasLines || !lyricsVisible;
      lyricsOverlay.classList.toggle("is-video-mode", video.classList.contains("is-video"));
    }
  }

  function renderLyrics() {
    if (!lyricsLines) return;
    lyricsLines.innerHTML = "";
    activeLineIdx = -1;
    const lines = (lyricsData && lyricsData.lines) || [];
    if (!lines.length) {
      const empty = document.createElement("p");
      empty.className = "lyrics-empty";
      empty.textContent = "Tidak ada lirik vokal yang terdeteksi pada lagu ini.";
      lyricsLines.appendChild(empty);
      return;
    }

    lines.forEach((line, idx) => {
      const el = document.createElement("div");
      el.className = "lyric-line";
      el.dataset.idx = String(idx);

      if (Array.isArray(line.words) && line.words.length) {
        line.words.forEach((w) => {
          const span = document.createElement("span");
          span.className = "lyric-word";
          span.textContent = w.text;
          el.appendChild(span);
        });
      } else {
        el.textContent = line.text || "";
      }

      el.addEventListener("click", (e) => {
        e.stopPropagation();
        if (!hasMedia) return;
        const targetTime = Number(line.start) || 0;
        video.currentTime = targetTime;
        syncGuide(true);
        syncLyrics(targetTime);
      });

      lyricsLines.appendChild(el);
    });
  }

  async function loadLyricsUrl(url) {
    if (!url) return;
    try {
      const res = await fetch(url, { method: "GET" });
      if (!res.ok) return;
      const data = await res.json();
      if (!data || !Array.isArray(data.lines)) return;
      lyricsData = data;
      renderLyrics();
      updateLyricsVisibility();
      syncLyrics(video.currentTime || 0);
    } catch (_) {
      /* Lirik gagal dimuat; abaikan agar playback tetap berjalan normal. */
    }
  }

  function syncLyrics(t) {
    if (!lyricsData || !Array.isArray(lyricsData.lines) || !lyricsData.lines.length) return;
    if (!lyricsLines) return;
    const lines = lyricsData.lines;
    const now = Number(t) || 0;

    // Cari baris yang sedang aktif berdasarkan waktu lagu.
    let currentIdx = -1;
    let lastStartedIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (now >= line.start) {
        lastStartedIdx = i;
        if (now <= line.end + 0.35) {
          currentIdx = i;
        }
      } else {
        break;
      }
    }

    const lineEls = lyricsLines.children;
    for (let i = 0; i < lines.length; i++) {
      const el = lineEls[i];
      if (!el) continue;
      const isActive = i === currentIdx;
      const isPast = currentIdx >= 0 ? i < currentIdx : i <= lastStartedIdx;
      el.classList.toggle("is-active", isActive);
      el.classList.toggle("is-past", !isActive && isPast);

      if (isActive && Array.isArray(lines[i].words) && lines[i].words.length) {
        const wordEls = el.children;
        const words = lines[i].words;
        for (let w = 0; w < words.length; w++) {
          if (wordEls[w]) {
            wordEls[w].classList.toggle("is-sung", now >= words[w].start);
          }
        }
      }
    }

    const focusIdx = currentIdx >= 0 ? currentIdx : Math.min(lines.length - 1, lastStartedIdx + 1);
    if (focusIdx !== activeLineIdx && focusIdx >= 0 && lineEls[focusIdx]) {
      activeLineIdx = focusIdx;
      const targetEl = lineEls[focusIdx];
      const top = targetEl.offsetTop - lyricsLines.clientHeight / 2 + targetEl.clientHeight / 2;
      lyricsLines.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    }
  }

  if (lyricsToggleBtn) {
    lyricsToggleBtn.addEventListener("click", () => {
      lyricsVisible = !lyricsVisible;
      updateLyricsVisibility();
    });
  }

  function parseLrcText(lrcText, totalDuration) {
    const tagRe = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
    const events = [];
    String(lrcText || "").split(/\r?\n/).forEach((rawLine) => {
      tagRe.lastIndex = 0;
      const tags = [];
      let m;
      while ((m = tagRe.exec(rawLine)) !== null) {
        const mins = parseInt(m[1], 10);
        const secs = parseInt(m[2], 10);
        const fracStr = m[3] || "0";
        let frac = 0;
        if (fracStr.length === 1) frac = parseInt(fracStr, 10) / 10;
        else if (fracStr.length === 2) frac = parseInt(fracStr, 10) / 100;
        else frac = parseInt(fracStr, 10) / 1000;
        tags.push(Math.round((mins * 60 + secs + frac) * 1000) / 1000);
      }
      if (!tags.length) return;
      const text = rawLine.replace(tagRe, "").trim();
      tags.forEach((ts) => events.push({ ts, text }));
    });

    events.sort((a, b) => a.ts - b.ts);
    const lines = [];
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!ev.text) continue;
      let end;
      if (i + 1 < events.length) {
        end = Math.max(ev.start !== undefined ? ev.start : ev.ts + 0.4, Math.round((events[i + 1].ts - 0.05) * 1000) / 1000);
      } else {
        end = Math.round((ev.ts + 5.0) * 1000) / 1000;
        if (isFinite(totalDuration) && totalDuration > ev.ts) {
          end = Math.min(end, Math.round(totalDuration * 1000) / 1000);
        }
      }
      lines.push({ start: ev.ts, end, text: ev.text, words: [] });
    }
    return lines;
  }

  async function loadLrcFile(file) {
    if (!file) return;
    const text = await file.text();
    const dur = isFinite(video.duration) && video.duration > 0 ? video.duration : null;
    const lines = parseLrcText(text, dur);
    if (!lines.length) {
      alert("Format file LRC tidak valid atau tidak berisi baris lirik dengan timestamp [mm:ss.xx].");
      return;
    }

    lyricsData = { source: "upload", lines };
    lyricsVisible = true;
    renderLyrics();
    updateLyricsVisibility();
    syncLyrics(video.currentTime || 0);

    // Jika lagu berasal dari Daftar Lagu di server, simpan LRC secara permanen.
    await saveLrcToLibrary(text);
  }

  async function saveLrcToLibrary(lrcText) {
    if (!activeLibraryId || apiBase === null) return;
    try {
      const res = await fetch(apiBase + "/api/library/" + activeLibraryId + "/lyrics/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lrc: lrcText }),
      });
      if (res.ok) {
        await refreshLibrary();
        markLibraryActive(activeLibraryId);
      }
    } catch (_) {
      /* Tetap tampil di browser meski penyimpanan ke server gagal. */
    }
  }

  function formatLrcTimestamp(sec) {
    const s = Math.max(0, Number(sec) || 0);
    const mins = Math.floor(s / 60);
    const rem = (s % 60).toFixed(2).padStart(5, "0");
    return "[" + String(mins).padStart(2, "0") + ":" + rem + "]";
  }

  function lyricsToLrcText(data) {
    if (!data || !Array.isArray(data.lines) || !data.lines.length) return "";
    return data.lines
      .map((line) => formatLrcTimestamp(line.start) + " " + (line.text || ""))
      .join("\n");
  }

  function openLyricsEditor() {
    if (!lyricsModal || !lyricsEditorText) return;
    lyricsEditorText.value = lyricsToLrcText(lyricsData);
    lyricsModal.hidden = false;
    lyricsEditorText.focus();
  }

  function closeLyricsEditor() {
    if (!lyricsModal) return;
    lyricsModal.hidden = true;
  }

  function shiftEditorTimestamps(deltaSec) {
    if (!lyricsEditorText) return;
    const tagRe = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
    lyricsEditorText.value = lyricsEditorText.value.replace(tagRe, (_m, mStr, sStr, fStr) => {
      const mins = parseInt(mStr, 10);
      const secs = parseInt(sStr, 10);
      let frac = 0;
      if (fStr) {
        if (fStr.length === 1) frac = parseInt(fStr, 10) / 10;
        else if (fStr.length === 2) frac = parseInt(fStr, 10) / 100;
        else frac = parseInt(fStr, 10) / 1000;
      }
      const next = Math.max(0, mins * 60 + secs + frac + deltaSec);
      return formatLrcTimestamp(next);
    });
  }

  if (lyricsEditBtn) {
    lyricsEditBtn.addEventListener("click", openLyricsEditor);
  }
  if (lyricsModalClose) lyricsModalClose.addEventListener("click", closeLyricsEditor);
  if (lyricsModalCancel) lyricsModalCancel.addEventListener("click", closeLyricsEditor);
  if (lyricsModal) {
    lyricsModal.addEventListener("click", (e) => {
      if (e.target === lyricsModal) closeLyricsEditor();
    });
  }
  if (lrcInsertTimeBtn && lyricsEditorText) {
    lrcInsertTimeBtn.addEventListener("click", () => {
      const tag = formatLrcTimestamp(video.currentTime || 0) + " ";
      const start = lyricsEditorText.selectionStart ?? lyricsEditorText.value.length;
      const end = lyricsEditorText.selectionEnd ?? start;
      const val = lyricsEditorText.value;
      lyricsEditorText.value = val.slice(0, start) + tag + val.slice(end);
      lyricsEditorText.selectionStart = lyricsEditorText.selectionEnd = start + tag.length;
      lyricsEditorText.focus();
    });
  }
  if (lrcShiftBackBtn) lrcShiftBackBtn.addEventListener("click", () => shiftEditorTimestamps(-0.5));
  if (lrcShiftFwdBtn) lrcShiftFwdBtn.addEventListener("click", () => shiftEditorTimestamps(0.5));
  if (lyricsModalSave && lyricsEditorText) {
    lyricsModalSave.addEventListener("click", async () => {
      const text = lyricsEditorText.value;
      if (!text.trim()) {
        clearLyrics();
        closeLyricsEditor();
        return;
      }
      const dur = isFinite(video.duration) && video.duration > 0 ? video.duration : null;
      const lines = parseLrcText(text, dur);
      if (!lines.length) {
        alert("Format LRC tidak valid. Pastikan setiap baris diawali timestamp seperti [00:12.50].");
        return;
      }
      lyricsData = { source: "upload", lines };
      lyricsVisible = true;
      renderLyrics();
      updateLyricsVisibility();
      syncLyrics(video.currentTime || 0);
      closeLyricsEditor();
      await saveLrcToLibrary(text);
    });
  }

  if (lrcUploadBtn && lrcFileInput) {
    lrcUploadBtn.addEventListener("click", () => {
      if (!hasMedia) {
        alert("Pilih atau muat lagu terlebih dahulu.");
        return;
      }
      lrcFileInput.click();
    });
    lrcFileInput.addEventListener("change", () => {
      const f = lrcFileInput.files && lrcFileInput.files[0];
      lrcFileInput.value = "";
      if (f) loadLrcFile(f);
    });
  }

  // ---------- Daftar Lagu (Library) ----------

  function fmtDate(sec) {
    if (!sec) return "";
    try {
      return new Date(sec * 1000).toLocaleDateString();
    } catch (_) {
      return "";
    }
  }

  function markLibraryActive(id) {
    activeLibraryId = id;
    libraryList.querySelectorAll(".lib-item").forEach((el) => {
      el.classList.toggle("is-active", el.dataset.id === id);
    });
  }

  function filterLibrary() {
    const query = librarySearch.value.trim().toLocaleLowerCase();
    const rows = Array.from(libraryList.querySelectorAll(".lib-item"));
    let visibleCount = 0;
    rows.forEach((row) => {
      const matches = !query || row.dataset.search.includes(query);
      row.hidden = !matches;
      if (matches) visibleCount++;
    });

    if (!query) {
      libraryStatus.textContent = libraryItems.length + " lagu tersimpan — klik ▶ untuk memutar (tidak perlu proses ulang).";
    } else if (visibleCount) {
      libraryStatus.textContent = visibleCount + " dari " + libraryItems.length + " lagu cocok.";
    } else {
      libraryStatus.textContent = "Tidak ditemukan lagu untuk “" + librarySearch.value.trim() + "”.";
    }
  }

  librarySearch.addEventListener("input", filterLibrary);

  function renderLibrary(items) {
    libraryItems = items || [];
    libraryList.innerHTML = "";
    if (!libraryItems.length) {
      librarySearch.hidden = true;
      librarySearch.value = "";
      libraryStatus.textContent =
        "Belum ada lagu tersimpan. Proses lagu dengan Mode AI, lalu hasilnya akan muncul di sini otomatis.";
      return;
    }
    librarySearch.hidden = false;
    libraryItems.forEach((entry) => {
      const row = document.createElement("div");
      row.className = "lib-item";
      row.dataset.id = entry.id;
      row.dataset.search = ((entry.title || "") + " " + (entry.original || "")).toLocaleLowerCase();

      const play = document.createElement("button");
      play.className = "lib-play";
      play.type = "button";
      play.textContent = "▶";
      play.title = "Putar lagu ini";
      play.addEventListener("click", () => loadLibrarySong(entry));

      const meta = document.createElement("div");
      meta.className = "lib-meta";
      const title = document.createElement("span");
      title.className = "lib-title";
      title.textContent = entry.title || "Tanpa judul";
      const sub = document.createElement("span");
      sub.className = "lib-sub";
      const bits = [];
      if (entry.created) bits.push(fmtDate(entry.created));
      if (entry.hasVocals) bits.push("vokal tersedia");
      if (entry.hasLyrics) bits.push("lirik tersedia");
      bits.push("siap diputar");
      sub.textContent = bits.join(" · ");
      meta.appendChild(title);
      meta.appendChild(sub);

      row.appendChild(play);
      row.appendChild(meta);
      if (lyricsReady) {
        const lyrBtn = document.createElement("button");
        lyrBtn.className = "lib-del";
        lyrBtn.type = "button";
        lyrBtn.textContent = "📝";
        lyrBtn.title = entry.hasLyrics ? "Perbarui lirik (LRCLIB / AI)" : "Buat lirik (LRCLIB / AI)";
        lyrBtn.addEventListener("click", () => generateLibraryLyrics(entry));
        row.appendChild(lyrBtn);
      }

      const del = document.createElement("button");
      del.className = "lib-del";
      del.type = "button";
      del.textContent = "🗑";
      del.title = "Hapus dari daftar";
      del.addEventListener("click", () => deleteLibrarySong(entry));

      const ren = document.createElement("button");
      ren.className = "lib-del";
      ren.type = "button";
      ren.textContent = "✏️";
      ren.title = "Ubah judul";
      ren.addEventListener("click", () => renameLibrarySong(entry));

      row.appendChild(ren);
      row.appendChild(del);
      libraryList.appendChild(row);
    });
    markLibraryActive(activeLibraryId);
    filterLibrary();
  }

  async function refreshLibrary() {
    if (apiBase === null) {
      libraryStatus.textContent =
        "Butuh server AI untuk daftar lagu. Nyalakan server\\run.bat (Windows) atau bash server/run.sh (Linux).";
      return;
    }
    try {
      const res = await fetch(apiBase + "/api/library", { method: "GET" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      renderLibrary(data.items || []);
    } catch (err) {
      libraryStatus.textContent = "⚠️ Gagal memuat daftar lagu: " + err.message;
    }
  }

  async function renameLibrarySong(entry) {
    const next = prompt("Judul lagu:", entry.title || "");
    if (next === null) return;
    const title = next.trim();
    if (!title) return;
    try {
      const res = await fetch(apiBase + "/api/library/" + entry.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      if (activeLibraryId === entry.id) {
        const titleEl = placeholder.querySelector(".ph-title");
        if (titleEl) titleEl.innerHTML = "<strong>" + escapeHtml(title) + "</strong>";
        if (guideReady) guideName = "Vokal — " + title;
      }
      await refreshLibrary();
    } catch (err) {
      libraryStatus.textContent = "⚠️ Gagal mengubah judul: " + err.message;
    }
  }

  async function deleteLibrarySong(entry) {
    if (!confirm("Hapus \"" + (entry.title || entry.id) + "\" dari daftar lagu?")) return;
    try {
      const res = await fetch(apiBase + "/api/library/" + entry.id, { method: "DELETE" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      if (activeLibraryId === entry.id) {
        activeLibraryId = null;
        setYoutubeSource("");
        clearGuide();
        clearLyrics();
        video.removeAttribute("src");
        try { video.load(); } catch (_) { /* noop */ }
        hasMedia = false;
        currentFile = null;
        if (lrcUploadBtn) lrcUploadBtn.hidden = true;
        if (lyricsEditBtn) lyricsEditBtn.hidden = true;
        placeholder.classList.add("no-media");
        refreshAiButton();
      }
      await refreshLibrary();
    } catch (err) {
      libraryStatus.textContent = "⚠️ Gagal menghapus: " + err.message;
    }
  }

  /** Putar lagu dari Library: karaoke sebagai lagu utama + vokal sebagai bantuan. */
  async function loadLibrarySong(entry) {
    if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
    currentFile = null;                 // tidak perlu diproses AI lagi
    aiDownload.hidden = true;
    if (aiVocalDownload) {
      aiVocalDownload.hidden = !entry.hasVocals;
      if (entry.hasVocals) aiVocalDownload.href = apiBase + entry.downloadUrl + "/vocals";
    }
    if (entry.downloadUrl) {
      aiDownload.href = apiBase + entry.downloadUrl;
      aiDownload.hidden = false;
    }
    aiSticky = false;
    refreshAiButton();

    clearGuide();
    clearLyrics();
    setYoutubeSource(entry.youtubeVideoId);
    video.src = apiBase + entry.karaokeUrl;
    video.load();
    video.classList.remove("is-video");
    placeholder.classList.add("is-audio");
    placeholder.classList.remove("no-media");

    const titleEl = placeholder.querySelector(".ph-title");
    if (titleEl) titleEl.innerHTML = "<strong>" + escapeHtml(entry.title || "Lagu tersimpan") + "</strong>";

    hasMedia = true;
    if (lrcUploadBtn) lrcUploadBtn.hidden = false;
    if (lyricsEditBtn) lyricsEditBtn.hidden = false;
    resizeCanvas();
    await ensureEngine();
    markLibraryActive(entry.id);
    libraryStatus.textContent = "Memutar dari daftar: " + (entry.title || entry.id);

    // Hasil AI sudah tanpa vokal → peredam dimatikan.
    vocal.value = "0";
    vocal.dispatchEvent(new Event("input"));
    if (soloBtn.getAttribute("aria-pressed") === "true") soloBtn.click();

    try { await video.play(); } catch (_) { /* noop */ }

    if (entry.hasVocals && entry.vocalsUrl) {
      await loadGuideUrl(apiBase + entry.vocalsUrl, "Vokal — " + (entry.title || ""));
      if (!video.paused) { try { await guide.play(); } catch (_) { /* noop */ } }
    }
    if (entry.hasLyrics && entry.lyricsUrl) {
      await loadLyricsUrl(apiBase + entry.lyricsUrl);
    }
  }

  async function generateLibraryLyrics(entry) {
    if (apiBase === null || aiBusy) return;
    aiBusy = true;
    aiSticky = true;
    refreshAiButton();
    aiProgressWrap.hidden = false;
    aiBar.style.width = "0%";
    aiBar.classList.add("is-indeterminate");
    aiStatus.textContent = "Membuat lirik untuk “" + (entry.title || entry.id) + "”…";

    try {
      const lang = aiLanguage ? aiLanguage.value : "";
      const res = await fetch(apiBase + "/api/library/" + entry.id + "/lyrics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: lang }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || ("Gagal (" + res.status + ")"));
      await pollAiJob(data.jobId);
    } catch (err) {
      aiStatus.textContent = "⚠️ " + err.message;
      aiBar.classList.remove("is-indeterminate");
      aiBusy = false;
      refreshAiButton();
    }
  }

  libraryRefresh.addEventListener("click", refreshLibrary);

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
    refreshYoutubeButton();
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
    youtubeReady = !!found.info.youtube;
    lyricsReady = !!found.info.lyrics;
    aiSticky = false;
    refreshLibrary();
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
    activeLibraryId = null;
    libraryList.querySelectorAll(".lib-item").forEach((el) => el.classList.remove("is-active"));
    aiProgressWrap.hidden = false;
    aiBar.style.width = "0%";
    aiBar.classList.add("is-indeterminate");
    aiStatus.textContent = "Mengunggah lagu ke server… (" + currentFile.name + ")";
    aiDownload.hidden = true;

    try {
      const form = new FormData();
      form.append("file", currentFile, currentFile.name);
      if (aiLanguage && aiLanguage.value) form.append("language", aiLanguage.value);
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
        if (aiVocalDownload) {
          if (job.vocalsUrl) {
            aiVocalDownload.href = apiBase + "/api/download/" + jobId + "/vocals";
            aiVocalDownload.hidden = false;
          } else {
            aiVocalDownload.hidden = true;
          }
        }
        await playAiResult(
          apiBase + job.resultUrl,
          jobId,
          job.vocalsUrl ? apiBase + job.vocalsUrl : null,
          job.lyricsUrl ? apiBase + job.lyricsUrl : null,
          job.youtubeVideoId
        );
        await refreshLibrary();
        markLibraryActive(job.libraryId || jobId);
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

  async function playAiResult(url, jobId, vocalsUrl, lyricsUrl, youtubeVideoId) {
    if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
    clearGuide();
    clearLyrics();
    setYoutubeSource(youtubeVideoId);
    video.src = url;
    video.load();
    video.classList.remove("is-video");
    placeholder.classList.add("is-audio");
    placeholder.classList.remove("no-media");

    const titleEl = placeholder.querySelector(".ph-title");
    if (titleEl) titleEl.innerHTML = "<strong>Hasil AI — tanpa vokal</strong>";

    hasMedia = true;
    if (lrcUploadBtn) lrcUploadBtn.hidden = false;
    if (lyricsEditBtn) lyricsEditBtn.hidden = false;
    resizeCanvas();
    await ensureEngine();

    // Hasil sudah tanpa vokal, jadi peredam dimatikan.
    vocal.value = "0";
    vocal.dispatchEvent(new Event("input"));
    if (soloBtn.getAttribute("aria-pressed") === "true") soloBtn.click();

    try { await video.play(); } catch (_) { /* noop */ }
    aiStatus.textContent = "✅ Memutar hasil AI (tanpa vokal). Kontrol Nada Dasar tetap bisa dipakai.";

    // Muat juga stem vokal sebagai "vokal panduan" — tinggal naikkan slidernya
    // bila butuh sedikit bantuan vokal saat menyanyi.
    if (vocalsUrl) {
      await loadGuideUrl(vocalsUrl, "Vokal (hasil AI)");
      try { await guide.play(); } catch (_) { /* noop */ }
      aiStatus.textContent =
        "✅ Memutar hasil AI (tanpa vokal). File vokal ikut dimuat — pakai slider " +
        "<em>Volume Vokal</em> untuk bantuan suara bila perlu.";
    }
    if (lyricsUrl) {
      await loadLyricsUrl(lyricsUrl);
    }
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
  setVisualizerEnabled(visualizerEnabled);

  function draw() {
    requestAnimationFrame(draw);
    if (!video.paused && lyricsData) {
      syncLyrics(video.currentTime);
    }
    const A = engine.analyser;
    if (!visualizerEnabled || !A || !placeholder.classList.contains("is-audio")) return;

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

  // ---------- Mode AI: proses dari link YouTube ----------

  function refreshYoutubeButton() {
    // apiBase "" berarti satu origin dengan server AI -> jangan pakai cek falsy.
    const can = aiReady && youtubeReady && !aiBusy;
    youtubeBtn.disabled = !can;
    if (!aiReady) {
      youtubeBtn.title = "Server AI belum aktif.";
    } else if (!youtubeReady) {
      youtubeBtn.title = "Fitur YouTube belum siap (butuh yt-dlp + ffmpeg di server).";
    } else if (aiBusy) {
      youtubeBtn.title = "Sedang memproses…";
    } else {
      youtubeBtn.title = "Unduh lagu dari YouTube lalu pisahkan vokalnya.";
    }
  }

  async function startYoutubeJob() {
    if (apiBase === null || aiBusy) return;
    const url = youtubeUrl.value.trim();
    if (!url) {
      alert("Tempel link YouTube terlebih dahulu.");
      youtubeUrl.focus();
      return;
    }
    if (!aiReady) { alert("Server AI belum aktif. Nyalakan server lalu coba lagi."); return; }
    if (!youtubeReady) { alert("Fitur YouTube belum siap. Pastikan yt-dlp dan ffmpeg terpasang di server."); return; }

    aiBusy = true;
    aiSticky = true;
    refreshAiButton();
    activeLibraryId = null;
    libraryList.querySelectorAll(".lib-item").forEach((el) => el.classList.remove("is-active"));
    aiProgressWrap.hidden = false;
    aiBar.style.width = "0%";
    aiBar.classList.add("is-indeterminate");
    aiStatus.textContent = "Mengirim link ke server…";
    aiDownload.hidden = true;

    try {
      const lang = aiLanguage ? aiLanguage.value : "";
      const res = await fetch(apiBase + "/api/youtube", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, language: lang }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || ("Gagal memproses (" + res.status + ")"));
      await pollAiJob(data.jobId);
    } catch (err) {
      aiStatus.textContent = "⚠️ " + err.message;
      aiBar.classList.remove("is-indeterminate");
      aiBusy = false;
      refreshAiButton();
    }
  }

  youtubeBtn.addEventListener("click", startYoutubeJob);
  youtubeUrl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      startYoutubeJob();
    }
  });

  // ---------- Shortcut keyboard ----------

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && lyricsModal && !lyricsModal.hidden) {
      closeLyricsEditor();
      return;
    }
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "TEXTAREA" || tag === "INPUT") return;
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
