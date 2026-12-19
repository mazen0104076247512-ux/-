/* =========================================================
   ميقات — Core Application Logic (Vanilla ES6+ / Offline PWA)
   Stopwatch, 99h Timer, Pomodoro, Music Player, Backgrounds,
   Ambient Sound Mixer & Session History
   ========================================================= */

(() => {
  'use strict';

  const STORAGE_KEY = 'miqat_app_state_v2';
  const RING_RADIUS = 152;
  const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS; // ~955.04
  const MAX_TIMER_MS = (99 * 3600 + 59 * 60 + 59) * 1000;
  const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

  // ── State ────────────────────────────────────────────────
  const defaultState = () => ({
    mode: 'stopwatch',
    sessionGoal: '',
    settings: {
      theme: 'dark',
      accent: 'cyan',
      showMs: true,
      muted: false,
      tickSound: false,
      alarmSound: 'chime',
      arabicDigits: false,
      wakeLock: false,
      bgPreset: 'default',
      customBgId: null,
      bgBlur: 4,
      bgDim: 35,
      musicVolume: 0.7,
      musicLoop: true,
      musicShuffle: false,
      lastTrackId: null,
    },
    stopwatch: {
      running: false,
      elapsedMs: 0,
      startedAt: null,
      laps: [],
    },
    timer: {
      running: false,
      durationMs: 99 * 3600 * 1000,
      remainingMs: 99 * 3600 * 1000,
      endAt: null,
      savedPresets: [],
    },
    pomodoro: {
      running: false,
      phase: 'focus',
      durations: { focus: 25, shortBreak: 5, longBreak: 15 },
      remainingMs: 25 * 60 * 1000,
      totalMs: 25 * 60 * 1000,
      endAt: null,
      round: 1,
      autoStart: false,
      statsDate: todayKey(),
      completedToday: 0,
      minutesToday: 0,
    },
    history: [], // { id, mode, title, durationMs, lapsCount, createdAt, dateKey }
  });

  let state = loadState();
  let lastTickSecond = { stopwatch: -1, timer: -1, pomodoro: -1 };
  let rafId = null;
  let audioCtx = null;
  let alarmInterval = null;
  let lastAlarmMode = null;
  let wakeLockSentinel = null;
  let deferredInstallPrompt = null;
  let historyFilter = 'all';

  // Ambient mixer nodes { rain, waves, brown }
  const ambientChannels = {};

  // Music player runtime
  const audioEl = new Audio();
  audioEl.preload = 'metadata';
  let tracks = []; // { id, name, size, type, url, blob }
  let currentTrackIndex = -1;
  let isSeeking = false;

  // Custom backgrounds runtime
  let customBgs = []; // { id, name, url }

  // ── DOM Cache ────────────────────────────────────────────
  const $ = (id) => document.getElementById(id);

  const els = {
    html: document.documentElement,
    body: document.body,
    customBgLayer: $('customBgLayer'),
    customBgOverlay: $('customBgOverlay'),
    liveClockLabel: $('liveClockLabel'),
    offlinePill: $('offlinePill'),
    offlineLabel: $('offlineLabel'),

    modeTabs: Array.from(document.querySelectorAll('.mode-tab')),
    dots: {
      stopwatch: $('dot-stopwatch'),
      timer: $('dot-timer'),
      pomodoro: $('dot-pomodoro'),
    },

    goalWrap: $('goalWrap'),
    sessionGoalInput: $('sessionGoalInput'),
    pomodoroPhases: $('pomodoroPhases'),
    phaseBtns: Array.from(document.querySelectorAll('#pomodoroPhases .pill-btn')),
    dialSection: $('dialSection'),

    dialWrapper: $('dialWrapper'),
    dialTicks: $('dialTicks'),
    dialProgress: $('dialProgress'),
    dialDot: $('dialDot'),
    dialStatusBadge: $('dialStatusBadge'),
    timeDisplay: $('timeDisplay'),
    timeMain: $('timeMain'),
    timeSub: $('timeSub'),
    timerEditor: $('timerEditor'),
    inputHours: $('inputHours'),
    inputMinutes: $('inputMinutes'),
    inputSeconds: $('inputSeconds'),
    dialMetaText: $('dialMetaText'),
    sessionDots: $('sessionDots'),

    fullscreenBtn: $('fullscreenBtn'),
    zenExitBtn: $('zenExitBtn'),
    startPauseBtn: $('startPauseBtn'),
    iconPlay: document.querySelector('#startPauseBtn .icon-play'),
    iconPause: document.querySelector('#startPauseBtn .icon-pause'),
    resetBtn: $('resetBtn'),
    contextBtn: $('contextBtn'),
    contextLabel: $('contextLabel'),
    iconLap: document.querySelector('#contextBtn .icon-lap'),
    iconPlus: document.querySelector('#contextBtn .icon-plus'),
    iconSkip: document.querySelector('#contextBtn .icon-skip'),
    hintContext: $('hintContext'),

    panels: {
      stopwatch: $('stopwatchPanel'),
      timer: $('timerPanel'),
      pomodoro: $('pomodoroPanel'),
      history: $('historyPanel'),
    },

    // Stopwatch
    saveStopwatchSessionBtn: $('saveStopwatchSessionBtn'),
    lapCountBadge: $('lapCountBadge'),
    toggleMsBtn: $('toggleMsBtn'),
    copyLapsBtn: $('copyLapsBtn'),
    exportLapsBtn: $('exportLapsBtn'),
    clearLapsBtn: $('clearLapsBtn'),
    lapStatsGrid: $('lapStatsGrid'),
    statFastest: $('statFastest'),
    statSlowest: $('statSlowest'),
    statAverage: $('statAverage'),
    statCurrentLap: $('statCurrentLap'),
    lapsEmptyState: $('lapsEmptyState'),
    lapsTable: $('lapsTable'),
    lapsTbody: $('lapsTbody'),

    // Timer
    quickPresetsGrid: $('quickPresetsGrid'),
    savedPresetsWrap: $('savedPresetsWrap'),
    savedPresetsGrid: $('savedPresetsGrid'),
    savePresetBtn: $('savePresetBtn'),

    // Pomodoro
    pomoCompletedToday: $('pomoCompletedToday'),
    pomoMinutesToday: $('pomoMinutesToday'),
    pomoCurrentRound: $('pomoCurrentRound'),
    pomoAutoToggle: $('pomoAutoToggle'),
    pomoFocusInput: $('pomoFocusInput'),
    pomoShortInput: $('pomoShortInput'),
    pomoLongInput: $('pomoLongInput'),
    resetPomoStatsBtn: $('resetPomoStatsBtn'),

    // History
    historyCountBadge: $('historyCountBadge'),
    exportHistoryBtn: $('exportHistoryBtn'),
    clearHistoryBtn: $('clearHistoryBtn'),
    histTodayCount: $('histTodayCount'),
    histTodayTime: $('histTodayTime'),
    histTotalCount: $('histTotalCount'),
    histTotalTime: $('histTotalTime'),
    historyFilters: $('historyFilters'),
    historyEmptyState: $('historyEmptyState'),
    historyItems: $('historyItems'),

    // Header actions
    installAppBtn: $('installAppBtn'),
    musicBtn: $('musicBtn'),
    bgBtn: $('bgBtn'),
    muteBtn: $('muteBtn'),
    iconSoundOn: document.querySelector('#muteBtn .icon-sound-on'),
    iconSoundOff: document.querySelector('#muteBtn .icon-sound-off'),
    shortcutsBtn: $('shortcutsBtn'),
    settingsBtn: $('settingsBtn'),

    // Music Studio & Mini Player
    miniPlayer: $('miniPlayer'),
    miniOpenBtn: $('miniOpenBtn'),
    miniTrackTitle: $('miniTrackTitle'),
    miniProgressFill: $('miniProgressFill'),
    miniPrevBtn: $('miniPrevBtn'),
    miniPlayBtn: $('miniPlayBtn'),
    miniIcoPlay: document.querySelector('#miniPlayBtn .mini-ico-play'),
    miniIcoPause: document.querySelector('#miniPlayBtn .mini-ico-pause'),
    miniNextBtn: $('miniNextBtn'),

    musicModal: $('musicModal'),
    musicModalTabs: $('musicModalTabs'),
    musicCustomPane: $('musicCustomPane'),
    musicAmbientPane: $('musicAmbientPane'),
    musicDropZone: $('musicDropZone'),
    musicFileInput: $('musicFileInput'),
    playerTitle: $('playerTitle'),
    playerTime: $('playerTime'),
    playerSeek: $('playerSeek'),
    shuffleBtn: $('shuffleBtn'),
    prevTrackBtn: $('prevTrackBtn'),
    playTrackBtn: $('playTrackBtn'),
    deckIcoPlay: document.querySelector('#playTrackBtn .deck-ico-play'),
    deckIcoPause: document.querySelector('#playTrackBtn .deck-ico-pause'),
    nextTrackBtn: $('nextTrackBtn'),
    loopBtn: $('loopBtn'),
    musicVolumeSlider: $('musicVolumeSlider'),
    musicVolumeLabel: $('musicVolumeLabel'),
    playlistCount: $('playlistCount'),
    clearPlaylistBtn: $('clearPlaylistBtn'),
    playlistEmpty: $('playlistEmpty'),
    playlistItems: $('playlistItems'),

    // Background Studio
    bgModal: $('bgModal'),
    bgFileInput: $('bgFileInput'),
    bgGallery: $('bgGallery'),
    customBgsWrap: $('customBgsWrap'),
    customBgsGallery: $('customBgsGallery'),
    bgBlurSlider: $('bgBlurSlider'),
    bgBlurLabel: $('bgBlurLabel'),
    bgDimSlider: $('bgDimSlider'),
    bgDimLabel: $('bgDimLabel'),

    // Settings & Modals
    settingsModal: $('settingsModal'),
    shortcutsModal: $('shortcutsModal'),
    presetModal: $('presetModal'),
    presetForm: $('presetForm'),
    presetNameInput: $('presetNameInput'),
    presetPreviewTime: $('presetPreviewTime'),
    alarmModal: $('alarmModal'),
    alarmTitle: $('alarmTitle'),
    alarmSubtitle: $('alarmSubtitle'),
    alarmSnoozeBtn: $('alarmSnoozeBtn'),
    alarmDismissBtn: $('alarmDismissBtn'),

    themeBtns: Array.from(document.querySelectorAll('[data-theme-opt]')),
    accentBtns: Array.from(document.querySelectorAll('[data-accent-opt]')),
    alarmSoundSelect: $('alarmSoundSelect'),
    testSoundBtn: $('testSoundBtn'),
    tickSoundToggle: $('tickSoundToggle'),
    wakeLockToggle: $('wakeLockToggle'),
    arabicDigitsToggle: $('arabicDigitsToggle'),
    notifyBtn: $('notifyBtn'),
    pwaStatusDesc: $('pwaStatusDesc'),
    pwaStatusBadge: $('pwaStatusBadge'),

    toastContainer: $('toastContainer'),
  };

  // ── Utilities ────────────────────────────────────────────
  function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  }

  function localizeDigits(str) {
    if (!state.settings.arabicDigits) return String(str);
    return String(str).replace(/\d/g, (d) => ARABIC_DIGITS[d]);
  }

  function pad2(n) {
    return String(Math.floor(n)).padStart(2, '0');
  }

  function formatHMS(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
  }

  function formatHMSCeil(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
  }

  function formatTrackTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '00:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${pad2(m)}:${pad2(s)}`;
  }

  function formatFileSize(bytes) {
    if (!bytes) return '';
    const mb = bytes / (1024 * 1024);
    return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
  }

  function formatLapTime(ms, includeMs = true) {
    const clamped = Math.max(0, ms);
    const totalSec = Math.floor(clamped / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const cs = Math.floor((clamped % 1000) / 10);
    const base = h > 0 ? `${pad2(h)}:${pad2(m)}:${pad2(s)}` : `${pad2(m)}:${pad2(s)}`;
    return includeMs ? `${base}.${pad2(cs)}` : base;
  }

  function formatDelta(diffMs) {
    const sign = diffMs >= 0 ? '+' : '-';
    return `${sign}${formatLapTime(Math.abs(diffMs), state.settings.showMs)}`;
  }

  function setSvgVisible(el, visible) {
    if (!el) return;
    el.hidden = !visible;
    el.style.display = visible ? '' : 'none';
  }

  function showToast(msg) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = msg;
    els.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(10px)';
      toast.style.transition = '0.22s ease';
      setTimeout(() => toast.remove(), 240);
    }, 2400);
  }

  // ── Persistence ──────────────────────────────────────────
  function loadState() {
    const base = defaultState();
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('miqat_app_state_v1');
      if (!raw) return base;
      const parsed = JSON.parse(raw);
      const merged = {
        ...base,
        ...parsed,
        settings: { ...base.settings, ...(parsed.settings || {}) },
        stopwatch: { ...base.stopwatch, ...(parsed.stopwatch || {}) },
        timer: { ...base.timer, ...(parsed.timer || {}) },
        pomodoro: { ...base.pomodoro, ...(parsed.pomodoro || {}) },
        history: Array.isArray(parsed.history) ? parsed.history : [],
      };
      if (merged.pomodoro.statsDate !== todayKey()) {
        merged.pomodoro.statsDate = todayKey();
        merged.pomodoro.completedToday = 0;
        merged.pomodoro.minutesToday = 0;
      }
      return merged;
    } catch {
      return base;
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
  }

  // ── PWA Offline & Install Support ────────────────────────
  function updateOnlineStatus() {
    const online = navigator.onLine;
    els.offlinePill.classList.toggle('is-offline', !online);
    els.offlineLabel.textContent = online ? 'جاهز أوف لاين' : 'وضع أوف لاين';
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) {
      els.pwaStatusBadge.textContent = 'غير مدعوم';
      return;
    }
    if (location.protocol === 'file:') {
      els.pwaStatusBadge.textContent = 'يعمل محلياً';
      els.pwaStatusDesc.textContent = 'افتحه عبر خادم محلي أو استضافة لتفعيل التثبيت الكامل';
      return;
    }
    navigator.serviceWorker
      .register('./sw.js')
      .then(() => {
        els.pwaStatusBadge.textContent = 'مفعّل ✓';
        els.pwaStatusDesc.textContent = 'تم تخزين التطبيق بالكامل على جهازك للعمل بدون إنترنت';
      })
      .catch(() => {
        els.pwaStatusBadge.textContent = 'جاهز';
      });
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    els.installAppBtn.hidden = false;
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    els.installAppBtn.hidden = true;
    showToast('تم تثبيت تطبيق ميقات بنجاح!');
  });

  // ── Wake Lock API ────────────────────────────────────────
  async function syncWakeLock() {
    if (!('wakeLock' in navigator)) return;
    const shouldHold =
      state.settings.wakeLock &&
      (state.stopwatch.running || state.timer.running || state.pomodoro.running);

    if (shouldHold && !wakeLockSentinel && document.visibilityState === 'visible') {
      try {
        wakeLockSentinel = await navigator.wakeLock.request('screen');
        wakeLockSentinel.addEventListener('release', () => {
          wakeLockSentinel = null;
        });
      } catch {}
    } else if (!shouldHold && wakeLockSentinel) {
      try {
        await wakeLockSentinel.release();
      } catch {}
      wakeLockSentinel = null;
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncWakeLock();
  });

  // ── Audio Engine (Tones + Multi-Track Offline Ambient Mixer) ──
  function ensureAudio() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq, startOffset, duration, type = 'sine', volume = 0.16) {
    if (state.settings.muted) return;
    const ctx = ensureAudio();
    if (!ctx) return;

    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  function playTick() {
    if (state.settings.muted || !state.settings.tickSound) return;
    playTone(1050, 0, 0.035, 'triangle', 0.03);
  }

  function playAlarmOnce(kind = state.settings.alarmSound) {
    if (state.settings.muted) return;
    if (kind === 'chime') {
      playTone(523.25, 0, 0.7, 'sine', 0.16);
      playTone(659.25, 0.18, 0.75, 'sine', 0.16);
      playTone(783.99, 0.36, 0.9, 'sine', 0.18);
    } else if (kind === 'crystal') {
      playTone(1046.5, 0, 0.45, 'sine', 0.12);
      playTone(1318.5, 0.12, 0.55, 'sine', 0.12);
      playTone(1568.0, 0.24, 0.75, 'sine', 0.14);
    } else if (kind === 'digital') {
      playTone(880, 0, 0.12, 'square', 0.06);
      playTone(880, 0.18, 0.12, 'square', 0.06);
      playTone(1174.66, 0.36, 0.2, 'square', 0.06);
    } else {
      playTone(392, 0, 1.1, 'sine', 0.14);
      playTone(493.88, 0.35, 1.2, 'sine', 0.13);
    }
  }

  function createNoiseBuffer(ctx, type) {
    const length = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    if (type === 'rain') {
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < length; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.950 * b2 + w * 0.048;
        data[i] = (b0 + b1 + b2 + w * 0.18) * 0.55;
      }
    } else {
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const w = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * w) / 1.02;
        lastOut = data[i];
        data[i] *= 3.0;
      }
    }
    return buffer;
  }

  function toggleAmbientChannel(soundKey) {
    const ctx = ensureAudio();
    if (!ctx) {
      showToast('المتصفح لا يدعم الصوت');
      return;
    }

    const btn = document.querySelector(`.ambient-toggle[data-sound="${soundKey}"]`);
    const volSlider = document.querySelector(`.ambient-vol[data-sound="${soundKey}"]`);
    const targetVol = Math.max(0.02, Number(volSlider ? volSlider.value : 0.4) * 0.38);

    if (ambientChannels[soundKey]) {
      const ch = ambientChannels[soundKey];
      ch.gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.28);
      setTimeout(() => {
        try { ch.source.stop(); } catch {}
        if (ch.lfo) try { ch.lfo.stop(); } catch {}
        ch.source.disconnect();
      }, 300);
      delete ambientChannels[soundKey];
      if (btn) {
        btn.classList.remove('is-on');
        btn.setAttribute('aria-pressed', 'false');
        btn.textContent = 'متوقف';
      }
    } else {
      const source = ctx.createBufferSource();
      source.buffer = createNoiseBuffer(ctx, soundKey === 'rain' ? 'rain' : 'brown');
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(targetVol, ctx.currentTime + 0.45);

      let lfo = null;
      if (soundKey === 'rain') {
        filter.type = 'bandpass';
        filter.frequency.value = 1100;
        filter.Q.value = 0.55;
      } else if (soundKey === 'waves') {
        filter.type = 'lowpass';
        filter.frequency.value = 380;
        lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.frequency.value = 0.14;
        lfoGain.gain.value = 220;
        lfo.connect(lfoGain);
        lfoGain.connect(filter.frequency);
        lfo.start();
      } else {
        filter.type = 'lowpass';
        filter.frequency.value = 420;
      }

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start();

      ambientChannels[soundKey] = { source, gain, filter, lfo };
      if (btn) {
        btn.classList.add('is-on');
        btn.setAttribute('aria-pressed', 'true');
        btn.textContent = 'يعمل';
      }
    }

    syncMusicHeaderBadge();
  }

  function updateAmbientVolume(soundKey, sliderVal) {
    const ch = ambientChannels[soundKey];
    if (!ch || !audioCtx) return;
    ch.gain.gain.setTargetAtTime(Math.max(0.001, sliderVal * 0.38), audioCtx.currentTime, 0.08);
  }

  function syncMusicHeaderBadge() {
    const hasAudio = !audioEl.paused || Object.keys(ambientChannels).length > 0;
    els.musicBtn.classList.toggle('is-active', hasAudio);
  }

  // ── Custom Music Player (IndexedDB Offline) ──────────────
  async function loadTracksFromDb() {
    if (!window.MiqatDB) return;
    try {
      const saved = await window.MiqatDB.getAllTracks();
      tracks = saved.map((t) => ({
        ...t,
        url: URL.createObjectURL(t.blob),
      }));
      if (tracks.length > 0) {
        const lastIdx = tracks.findIndex((t) => t.id === state.settings.lastTrackId);
        currentTrackIndex = lastIdx >= 0 ? lastIdx : 0;
        loadTrack(currentTrackIndex, false);
      }
      renderPlaylist();
      updateMiniPlayer();
    } catch {}
  }

  async function addAudioFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('audio/'));
    if (files.length === 0) {
      showToast('اختر ملفات صوتية صالحة (MP3 / WAV / OGG)');
      return;
    }

    let added = 0;
    for (const file of files) {
      const id = `trk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const cleanName = file.name.replace(/\.[^/.]+$/, '');
      const record = { id, name: cleanName, size: file.size, type: file.type, blob: file };
      try {
        if (window.MiqatDB) await window.MiqatDB.saveTrack(record);
      } catch {
        showToast('المساحة التخزينية غير كافية لحفظ هذا الملف أوف لاين');
      }
      tracks.push({ ...record, url: URL.createObjectURL(file) });
      added += 1;
    }

    if (currentTrackIndex === -1 && tracks.length > 0) {
      currentTrackIndex = 0;
      loadTrack(0, false);
    }

    renderPlaylist();
    updateMiniPlayer();
    showToast(`تمت إضافة ${localizeDigits(added)} مقطع إلى قائمة التشغيل`);
  }

  function loadTrack(index, autoplay = true) {
    if (index < 0 || index >= tracks.length) return;
    currentTrackIndex = index;
    const t = tracks[index];
    state.settings.lastTrackId = t.id;
    saveState();

    audioEl.src = t.url;
    audioEl.volume = state.settings.muted ? 0 : state.settings.musicVolume;
    els.playerTitle.textContent = t.name;
    els.miniTrackTitle.textContent = t.name;
    els.playerSeek.value = 0;
    els.miniProgressFill.style.width = '0%';

    if (autoplay) {
      audioEl.play().catch(() => {});
    }
    renderPlaylist();
    updateMiniPlayer();
  }

  function toggleTrackPlay() {
    if (tracks.length === 0) {
      openModal('musicModal');
      showToast('أضف مقطعاً صوتياً أولاً');
      return;
    }
    if (currentTrackIndex === -1) loadTrack(0, true);
    else if (audioEl.paused) {
      audioEl.volume = state.settings.muted ? 0 : state.settings.musicVolume;
      audioEl.play().catch(() => {});
    } else {
      audioEl.pause();
    }
    updateMiniPlayer();
  }

  function playNextTrack() {
    if (tracks.length === 0) return;
    if (state.settings.musicShuffle && tracks.length > 1) {
      let next = currentTrackIndex;
      while (next === currentTrackIndex) {
        next = Math.floor(Math.random() * tracks.length);
      }
      loadTrack(next, true);
      return;
    }
    const next = (currentTrackIndex + 1) % tracks.length;
    if (next === 0 && !state.settings.musicLoop) {
      audioEl.pause();
      return;
    }
    loadTrack(next, true);
  }

  function playPrevTrack() {
    if (tracks.length === 0) return;
    if (audioEl.currentTime > 3) {
      audioEl.currentTime = 0;
      return;
    }
    const prev = (currentTrackIndex - 1 + tracks.length) % tracks.length;
    loadTrack(prev, true);
  }

  function renderPlaylist() {
    els.playlistCount.textContent = localizeDigits(tracks.length);
    els.clearPlaylistBtn.disabled = tracks.length === 0;
    els.playlistEmpty.hidden = tracks.length > 0;
    els.playlistItems.innerHTML = '';

    const frag = document.createDocumentFragment();
    tracks.forEach((t, idx) => {
      const row = document.createElement('div');
      row.className = `track-row${idx === currentTrackIndex ? ' active' : ''}`;

      const name = document.createElement('span');
      name.className = 'track-name';
      name.textContent = t.name;

      const size = document.createElement('span');
      size.className = 'track-size';
      size.textContent = formatFileSize(t.size);

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'item-del-btn';
      del.setAttribute('aria-label', `حذف ${t.name}`);
      del.textContent = '✕';
      del.addEventListener('click', async (e) => {
        e.stopPropagation();
        URL.revokeObjectURL(t.url);
        if (window.MiqatDB) await window.MiqatDB.deleteTrack(t.id).catch(() => {});
        const wasPlaying = idx === currentTrackIndex && !audioEl.paused;
        tracks.splice(idx, 1);
        if (tracks.length === 0) {
          audioEl.pause();
          audioEl.src = '';
          currentTrackIndex = -1;
          els.playerTitle.textContent = 'لم يتم اختيار مقطع';
          els.playerTime.textContent = '00:00 / 00:00';
        } else if (idx === currentTrackIndex) {
          currentTrackIndex = idx % tracks.length;
          loadTrack(currentTrackIndex, wasPlaying);
        } else if (idx < currentTrackIndex) {
          currentTrackIndex -= 1;
        }
        renderPlaylist();
        updateMiniPlayer();
      });

      row.addEventListener('click', () => loadTrack(idx, true));
      row.append(name, size, del);
      frag.appendChild(row);
    });
    els.playlistItems.appendChild(frag);
  }

  function updateMiniPlayer() {
    const hasTrack = tracks.length > 0 && currentTrackIndex >= 0;
    els.miniPlayer.hidden = !hasTrack;
    const playing = !audioEl.paused;
    setSvgVisible(els.miniIcoPlay, !playing);
    setSvgVisible(els.miniIcoPause, playing);
    setSvgVisible(els.deckIcoPlay, !playing);
    setSvgVisible(els.deckIcoPause, playing);
    els.miniOpenBtn.classList.toggle('is-playing', playing);
    syncMusicHeaderBadge();
  }

  // ── Background Studio (Curated + Custom Offline Images) ──
  async function loadBackgroundsFromDb() {
    if (!window.MiqatDB) return;
    try {
      const saved = await window.MiqatDB.getAllBackgrounds();
      customBgs = saved.map((b) => ({
        ...b,
        url: URL.createObjectURL(b.blob),
      }));
      renderCustomBackgrounds();
      applyBackground();
    } catch {}
  }

  function applyBackground() {
    const s = state.settings;
    document.documentElement.style.setProperty('--bg-blur', `${s.bgBlur}px`);
    document.documentElement.style.setProperty('--bg-dim', (s.bgDim / 100).toFixed(2));
    els.bgBlurSlider.value = s.bgBlur;
    els.bgBlurLabel.textContent = `${s.bgBlur}px`;
    els.bgDimSlider.value = s.bgDim;
    els.bgDimLabel.textContent = `${s.bgDim}%`;

    const custom = s.customBgId ? customBgs.find((b) => b.id === s.customBgId) : null;
    if (custom) {
      els.html.setAttribute('data-bg', 'custom');
      els.customBgLayer.style.backgroundImage = `url("${custom.url}")`;
      els.customBgLayer.classList.add('has-image');
      els.customBgOverlay.classList.add('active');
    } else {
      els.html.setAttribute('data-bg', s.bgPreset || 'default');
      els.customBgLayer.style.backgroundImage = '';
      els.customBgLayer.classList.remove('has-image');
      els.customBgOverlay.classList.remove('active');
    }

    els.bgGallery.querySelectorAll('.bg-tile').forEach((tile) => {
      tile.classList.toggle('active', !custom && tile.dataset.bgOpt === s.bgPreset);
    });
    els.customBgsGallery.querySelectorAll('.bg-tile').forEach((tile) => {
      tile.classList.toggle('active', custom && tile.dataset.customBgId === custom.id);
    });
  }

  function renderCustomBackgrounds() {
    els.customBgsWrap.hidden = customBgs.length === 0;
    els.customBgsGallery.innerHTML = '';
    const frag = document.createDocumentFragment();
    customBgs.forEach((bg) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bg-tile';
      btn.dataset.customBgId = bg.id;

      const prev = document.createElement('span');
      prev.className = 'bg-preview';
      prev.style.backgroundImage = `url("${bg.url}")`;

      const name = document.createElement('span');
      name.className = 'bg-tile-name';
      name.textContent = bg.name;

      const del = document.createElement('span');
      del.className = 'preset-delete';
      del.setAttribute('role', 'button');
      del.setAttribute('aria-label', 'حذف الخلفية');
      del.textContent = '✕';
      del.addEventListener('click', async (e) => {
        e.stopPropagation();
        URL.revokeObjectURL(bg.url);
        if (window.MiqatDB) await window.MiqatDB.deleteBackground(bg.id).catch(() => {});
        customBgs = customBgs.filter((x) => x.id !== bg.id);
        if (state.settings.customBgId === bg.id) {
          state.settings.customBgId = null;
          saveState();
        }
        renderCustomBackgrounds();
        applyBackground();
      });

      btn.addEventListener('click', () => {
        state.settings.customBgId = bg.id;
        saveState();
        applyBackground();
      });

      btn.append(prev, name, del);
      frag.appendChild(btn);
    });
    els.customBgsGallery.appendChild(frag);
  }

  async function addBackgroundImage(file) {
    if (!file || !file.type.startsWith('image/')) {
      showToast('اختر صورة صالحة (PNG / JPG / WebP)');
      return;
    }
    const id = `bg-${Date.now()}`;
    const name = file.name.replace(/\.[^/.]+$/, '').slice(0, 18) || 'خلفية مخصصة';
    const record = { id, name, blob: file };
    try {
      if (window.MiqatDB) await window.MiqatDB.saveBackground(record);
    } catch {
      showToast('تعذّر حفظ الصورة محلياً');
    }
    customBgs.push({ ...record, url: URL.createObjectURL(file) });
    state.settings.customBgId = id;
    saveState();
    renderCustomBackgrounds();
    applyBackground();
    showToast('تم تغيير الخلفية وحفظها أوف لاين');
  }

  // ── Session History ──────────────────────────────────────
  function addHistoryEntry(mode, durationMs, defaultTitle, lapsCount = 0) {
    if (durationMs < 1000) return;
    const goal = state.sessionGoal.trim();
    state.history.unshift({
      id: `h-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      mode,
      title: goal || defaultTitle,
      durationMs,
      lapsCount,
      createdAt: Date.now(),
      dateKey: todayKey(),
    });
    if (state.history.length > 200) state.history.length = 200;
    saveState();
    renderHistory();
  }

  function renderHistory() {
    const all = state.history;
    const today = todayKey();
    const todayItems = all.filter((h) => h.dateKey === today);
    const todayMs = todayItems.reduce((sum, h) => sum + h.durationMs, 0);
    const totalMs = all.reduce((sum, h) => sum + h.durationMs, 0);

    els.historyCountBadge.textContent = localizeDigits(all.length);
    els.histTodayCount.textContent = localizeDigits(todayItems.length);
    els.histTodayTime.textContent = localizeDigits(formatHMS(todayMs));
    els.histTotalCount.textContent = localizeDigits(all.length);
    els.histTotalTime.textContent = localizeDigits(formatHMS(totalMs));
    els.exportHistoryBtn.disabled = all.length === 0;
    els.clearHistoryBtn.disabled = all.length === 0;

    const filtered = historyFilter === 'all' ? all : all.filter((h) => h.mode === historyFilter);
    els.historyEmptyState.hidden = filtered.length > 0;
    els.historyItems.hidden = filtered.length === 0;

    const modeNames = { stopwatch: 'ساعة إيقاف', timer: 'مؤقت تنازلي', pomodoro: 'تركيز' };
    els.historyItems.innerHTML = '';
    const frag = document.createDocumentFragment();
    filtered.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'history-item';

      const main = document.createElement('div');
      main.className = 'history-item-main';
      const title = document.createElement('div');
      title.className = 'history-item-title';
      title.textContent = item.title;

      const meta = document.createElement('div');
      meta.className = 'history-item-meta';
      const tag = document.createElement('span');
      tag.className = 'history-tag';
      tag.textContent = modeNames[item.mode] || item.mode;
      const d = new Date(item.createdAt);
      const timeStr = document.createElement('span');
      timeStr.textContent = `${d.toLocaleDateString('ar-EG')} • ${localizeDigits(`${pad2(d.getHours())}:${pad2(d.getMinutes())}`)}`;
      meta.append(tag, timeStr);
      if (item.lapsCount > 0) {
        const lapsTag = document.createElement('span');
        lapsTag.textContent = `• ${localizeDigits(item.lapsCount)} لفات`;
        meta.appendChild(lapsTag);
      }
      main.append(title, meta);

      const right = document.createElement('div');
      right.className = 'history-item-right';
      const dur = document.createElement('span');
      dur.className = 'history-dur';
      dur.dir = 'ltr';
      dur.textContent = localizeDigits(formatHMS(item.durationMs));
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'item-del-btn';
      del.setAttribute('aria-label', 'حذف الجلسة');
      del.textContent = '✕';
      del.addEventListener('click', () => {
        state.history = state.history.filter((x) => x.id !== item.id);
        saveState();
        renderHistory();
      });
      right.append(dur, del);

      row.append(main, right);
      frag.appendChild(row);
    });
    els.historyItems.appendChild(frag);
  }

  function buildHistoryCsv() {
    const header = 'الوضع,العنوان,المدة,اللفات,التاريخ\n';
    const modeNames = { stopwatch: 'ساعة إيقاف', timer: 'مؤقت تنازلي', pomodoro: 'تركيز' };
    const rows = state.history
      .map((h) => {
        const safe = `"${String(h.title).replace(/"/g, '""')}"`;
        const date = new Date(h.createdAt).toISOString().slice(0, 16).replace('T', ' ');
        return `${modeNames[h.mode] || h.mode},${safe},${formatHMS(h.durationMs)},${h.lapsCount || 0},${date}`;
      })
      .join('\n');
    return '\uFEFF' + header + rows;
  }

  // ── Desktop Notification ─────────────────────────────────
  function sendDesktopNotification(title, body) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    if (document.visibilityState === 'visible') return;
    try { new Notification(title, { body }); } catch {}
  }

  // ── SVG Dial Initialization ──────────────────────────────
  function buildDialTicks() {
    const frag = document.createDocumentFragment();
    const ns = 'http://www.w3.org/2000/svg';
    const cx = 180;
    const cy = 180;
    for (let i = 0; i < 60; i++) {
      const isMajor = i % 5 === 0;
      const angle = (i / 60) * 2 * Math.PI - Math.PI / 2;
      const rOuter = 138;
      const rInner = isMajor ? 128 : 133;
      const line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', (cx + Math.cos(angle) * rInner).toFixed(2));
      line.setAttribute('y1', (cy + Math.sin(angle) * rInner).toFixed(2));
      line.setAttribute('x2', (cx + Math.cos(angle) * rOuter).toFixed(2));
      line.setAttribute('y2', (cy + Math.sin(angle) * rOuter).toFixed(2));
      if (isMajor) line.classList.add('major');
      frag.appendChild(line);
    }
    els.dialTicks.appendChild(frag);
    els.dialProgress.style.strokeDasharray = RING_CIRCUMFERENCE.toFixed(2);
  }

  function setRingProgress(fraction) {
    const f = Math.max(0, Math.min(1, fraction));
    const offset = RING_CIRCUMFERENCE * (1 - f);
    els.dialProgress.style.strokeDashoffset = offset.toFixed(2);
    const angle = f * 2 * Math.PI - Math.PI / 2;
    els.dialDot.setAttribute('cx', (180 + Math.cos(angle) * RING_RADIUS).toFixed(2));
    els.dialDot.setAttribute('cy', (180 + Math.sin(angle) * RING_RADIUS).toFixed(2));
    els.dialWrapper.classList.toggle('has-progress', f > 0.002);
  }

  // ── Live Timing Getters ──────────────────────────────────
  function getStopwatchMs() {
    if (state.stopwatch.running && state.stopwatch.startedAt) {
      return state.stopwatch.elapsedMs + (Date.now() - state.stopwatch.startedAt);
    }
    return state.stopwatch.elapsedMs;
  }

  function getTimerRemainingMs() {
    if (state.timer.running && state.timer.endAt) {
      return Math.max(0, state.timer.endAt - Date.now());
    }
    return state.timer.remainingMs;
  }

  function getPomoRemainingMs() {
    if (state.pomodoro.running && state.pomodoro.endAt) {
      return Math.max(0, state.pomodoro.endAt - Date.now());
    }
    return state.pomodoro.remainingMs;
  }

  // ── Mode Actions ─────────────────────────────────────────
  function setMode(mode) {
    if (!['stopwatch', 'timer', 'pomodoro', 'history'].includes(mode)) return;
    state.mode = mode;
    saveState();

    els.modeTabs.forEach((tab) => {
      const active = tab.dataset.mode === mode;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
    });

    Object.entries(els.panels).forEach(([key, panel]) => {
      panel.hidden = key !== mode;
    });

    const isHistory = mode === 'history';
    els.dialSection.hidden = isHistory;
    els.goalWrap.hidden = isHistory;
    els.pomodoroPhases.hidden = mode !== 'pomodoro';
    els.sessionDots.hidden = mode !== 'pomodoro';

    updateControlLabels();
    renderTimerEditorInputs();
    renderLaps();
    renderSavedPresets();
    renderPomodoroUI();
    renderHistory();
    renderFrame();
  }

  function toggleStartPause() {
    if (state.mode === 'history') return;
    ensureAudio();
    const m = state.mode;

    if (m === 'stopwatch') {
      if (state.stopwatch.running) {
        state.stopwatch.elapsedMs = getStopwatchMs();
        state.stopwatch.running = false;
        state.stopwatch.startedAt = null;
      } else {
        state.stopwatch.startedAt = Date.now();
        state.stopwatch.running = true;
      }
    } else if (m === 'timer') {
      if (state.timer.running) {
        state.timer.remainingMs = getTimerRemainingMs();
        state.timer.running = false;
        state.timer.endAt = null;
      } else {
        if (state.timer.remainingMs <= 0) syncTimerFromInputs();
        if (state.timer.remainingMs <= 0) {
          showToast('حدّد مدة زمنية أكبر من صفر أولاً');
          els.inputMinutes.focus();
          return;
        }
        state.timer.endAt = Date.now() + state.timer.remainingMs;
        state.timer.running = true;
      }
    } else if (m === 'pomodoro') {
      if (state.pomodoro.running) {
        state.pomodoro.remainingMs = getPomoRemainingMs();
        state.pomodoro.running = false;
        state.pomodoro.endAt = null;
      } else {
        if (state.pomodoro.remainingMs <= 0) state.pomodoro.remainingMs = state.pomodoro.totalMs;
        state.pomodoro.endAt = Date.now() + state.pomodoro.remainingMs;
        state.pomodoro.running = true;
      }
    }

    saveState();
    updateControlLabels();
    syncWakeLock();
    renderFrame();
  }

  function resetCurrent() {
    const m = state.mode;
    if (m === 'stopwatch') {
      state.stopwatch.running = false;
      state.stopwatch.elapsedMs = 0;
      state.stopwatch.startedAt = null;
      state.stopwatch.laps = [];
      renderLaps();
    } else if (m === 'timer') {
      state.timer.running = false;
      state.timer.endAt = null;
      state.timer.remainingMs = state.timer.durationMs;
      renderTimerEditorInputs();
    } else if (m === 'pomodoro') {
      state.pomodoro.running = false;
      state.pomodoro.endAt = null;
      const mins = state.pomodoro.durations[state.pomodoro.phase];
      state.pomodoro.totalMs = mins * 60 * 1000;
      state.pomodoro.remainingMs = state.pomodoro.totalMs;
    }

    saveState();
    updateControlLabels();
    syncWakeLock();
    renderFrame();
  }

  function handleContextAction() {
    if (state.mode === 'stopwatch') recordLap();
    else if (state.mode === 'timer') extendTimer(60 * 1000);
    else if (state.mode === 'pomodoro') advancePomodoroPhase(false);
  }

  // ── Stopwatch Laps ───────────────────────────────────────
  function recordLap() {
    const totalMs = getStopwatchMs();
    if (!state.stopwatch.running && totalMs <= 0) return;

    const prevTotal = state.stopwatch.laps.length > 0 ? state.stopwatch.laps[0].totalMs : 0;
    const lapMs = Math.max(0, totalMs - prevTotal);
    const lapNumber = state.stopwatch.laps.length + 1;

    state.stopwatch.laps.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      num: lapNumber,
      totalMs,
      lapMs,
      label: `لفة ${lapNumber}`,
    });

    playTone(680, 0, 0.06, 'sine', 0.05);
    saveState();
    renderLaps();
    updateControlLabels();
  }

  function renderLaps() {
    const laps = state.stopwatch.laps;
    const count = laps.length;
    const elapsed = getStopwatchMs();

    els.saveStopwatchSessionBtn.disabled = elapsed < 1000;
    els.lapCountBadge.textContent = localizeDigits(count);
    els.copyLapsBtn.disabled = count === 0;
    els.exportLapsBtn.disabled = count === 0;
    els.clearLapsBtn.disabled = count === 0;
    els.lapsEmptyState.hidden = count > 0;
    els.lapsTable.hidden = count === 0;
    els.lapStatsGrid.hidden = count === 0;

    if (count === 0) {
      els.lapsTbody.innerHTML = '';
      return;
    }

    let minLap = Infinity;
    let maxLap = -Infinity;
    let sum = 0;
    laps.forEach((lap) => {
      if (lap.lapMs < minLap) minLap = lap.lapMs;
      if (lap.lapMs > maxLap) maxLap = lap.lapMs;
      sum += lap.lapMs;
    });
    const avg = sum / count;

    els.statFastest.textContent = localizeDigits(formatLapTime(minLap, state.settings.showMs));
    els.statSlowest.textContent = localizeDigits(formatLapTime(maxLap, state.settings.showMs));
    els.statAverage.textContent = localizeDigits(formatLapTime(avg, state.settings.showMs));

    const frag = document.createDocumentFragment();
    laps.forEach((lap) => {
      const tr = document.createElement('tr');
      const isBest = count >= 2 && lap.lapMs === minLap;
      const isWorst = count >= 2 && lap.lapMs === maxLap && maxLap !== minLap;
      const diff = lap.lapMs - avg;

      const tdNum = document.createElement('td');
      tdNum.className = 'lap-num';
      tdNum.textContent = localizeDigits(lap.num);

      const tdLabel = document.createElement('td');
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'lap-label-input';
      input.value = lap.label;
      input.maxLength = 28;
      input.setAttribute('aria-label', `اسم اللفة ${lap.num}`);
      input.addEventListener('change', () => {
        lap.label = input.value.trim() || `لفة ${lap.num}`;
        saveState();
      });
      tdLabel.appendChild(input);

      const tdLap = document.createElement('td');
      tdLap.className = 'lap-mono';
      const lapSpan = document.createElement('span');
      lapSpan.textContent = localizeDigits(formatLapTime(lap.lapMs, state.settings.showMs));
      tdLap.appendChild(lapSpan);
      if (isBest) {
        const b = document.createElement('span');
        b.className = 'lap-badge best';
        b.textContent = 'الأسرع';
        tdLap.appendChild(b);
      } else if (isWorst) {
        const b = document.createElement('span');
        b.className = 'lap-badge worst';
        b.textContent = 'الأبطأ';
        tdLap.appendChild(b);
      }

      const tdTotal = document.createElement('td');
      tdTotal.className = 'lap-mono';
      tdTotal.textContent = localizeDigits(formatLapTime(lap.totalMs, state.settings.showMs));

      const tdDelta = document.createElement('td');
      tdDelta.className = 'lap-mono lap-delta';
      if (count >= 2) {
        tdDelta.classList.add(diff <= 0 ? 'fast' : 'slow');
        tdDelta.textContent = localizeDigits(formatDelta(diff));
      } else {
        tdDelta.textContent = '—';
      }

      tr.append(tdNum, tdLabel, tdLap, tdTotal, tdDelta);
      frag.appendChild(tr);
    });

    els.lapsTbody.innerHTML = '';
    els.lapsTbody.appendChild(frag);
  }

  function buildLapsCsv() {
    const header = 'الرقم,الاسم,زمن اللفة,الوقت الكلي\n';
    const rows = [...state.stopwatch.laps]
      .reverse()
      .map((l) => {
        const safeLabel = `"${String(l.label).replace(/"/g, '""')}"`;
        return `${l.num},${safeLabel},${formatLapTime(l.lapMs, true)},${formatLapTime(l.totalMs, true)}`;
      })
      .join('\n');
    return '\uFEFF' + header + rows;
  }

  // ── Timer Editing & Presets ──────────────────────────────
  function renderTimerEditorInputs() {
    const totalSec = Math.max(0, Math.round(state.timer.durationMs / 1000));
    els.inputHours.value = pad2(Math.floor(totalSec / 3600));
    els.inputMinutes.value = pad2(Math.floor((totalSec % 3600) / 60));
    els.inputSeconds.value = pad2(totalSec % 60);
  }

  function syncTimerFromInputs() {
    const h = Math.min(99, Math.max(0, parseInt(els.inputHours.value, 10) || 0));
    const m = Math.min(59, Math.max(0, parseInt(els.inputMinutes.value, 10) || 0));
    const s = Math.min(59, Math.max(0, parseInt(els.inputSeconds.value, 10) || 0));
    els.inputHours.value = pad2(h);
    els.inputMinutes.value = pad2(m);
    els.inputSeconds.value = pad2(s);

    const ms = (h * 3600 + m * 60 + s) * 1000;
    state.timer.durationMs = ms;
    state.timer.remainingMs = ms;
    saveState();
    updateControlLabels();
    renderFrame();
  }

  function nudgeTimerUnit(unit, delta) {
    let h = parseInt(els.inputHours.value, 10) || 0;
    let m = parseInt(els.inputMinutes.value, 10) || 0;
    let s = parseInt(els.inputSeconds.value, 10) || 0;
    if (unit === 'hours') h = (h + delta + 100) % 100;
    if (unit === 'minutes') m = (m + delta + 60) % 60;
    if (unit === 'seconds') s = (s + delta + 60) % 60;
    els.inputHours.value = pad2(h);
    els.inputMinutes.value = pad2(m);
    els.inputSeconds.value = pad2(s);
    syncTimerFromInputs();
  }

  function applyTimerPreset(seconds) {
    const ms = Math.min(MAX_TIMER_MS, Math.max(1000, seconds * 1000));
    state.timer.running = false;
    state.timer.endAt = null;
    state.timer.durationMs = ms;
    state.timer.remainingMs = ms;
    saveState();
    renderTimerEditorInputs();
    updateControlLabels();
    renderFrame();
    showToast(`تم ضبط المؤقت على ${localizeDigits(formatHMS(ms))}`);
  }

  function extendTimer(addMs) {
    if (state.timer.running && state.timer.endAt) {
      state.timer.endAt += addMs;
      state.timer.durationMs = Math.max(state.timer.durationMs, state.timer.endAt - Date.now());
    } else {
      const next = Math.min(MAX_TIMER_MS, state.timer.remainingMs + addMs);
      state.timer.remainingMs = next;
      state.timer.durationMs = Math.max(state.timer.durationMs, next);
      renderTimerEditorInputs();
    }
    saveState();
    renderFrame();
    showToast('تمت إضافة دقيقة واحدة');
  }

  function renderSavedPresets() {
    const list = state.timer.savedPresets;
    els.savedPresetsWrap.hidden = list.length === 0;
    if (list.length === 0) {
      els.savedPresetsGrid.innerHTML = '';
      return;
    }

    const frag = document.createDocumentFragment();
    list.forEach((p) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'preset-card';

      const time = document.createElement('span');
      time.className = 'preset-time';
      time.dir = 'ltr';
      time.textContent = localizeDigits(formatHMS(p.seconds * 1000));

      const name = document.createElement('span');
      name.className = 'preset-name';
      name.textContent = p.name;

      const del = document.createElement('span');
      del.className = 'preset-delete';
      del.setAttribute('role', 'button');
      del.setAttribute('aria-label', `حذف ${p.name}`);
      del.textContent = '✕';
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        state.timer.savedPresets = state.timer.savedPresets.filter((item) => item.id !== p.id);
        saveState();
        renderSavedPresets();
        showToast('تم حذف المؤقت المحفوظ');
      });

      card.addEventListener('click', () => applyTimerPreset(p.seconds));
      card.append(time, name, del);
      frag.appendChild(card);
    });

    els.savedPresetsGrid.innerHTML = '';
    els.savedPresetsGrid.appendChild(frag);
  }

  // ── Pomodoro Logic ───────────────────────────────────────
  function setPomodoroPhase(phase) {
    if (!['focus', 'shortBreak', 'longBreak'].includes(phase)) return;
    state.pomodoro.running = false;
    state.pomodoro.endAt = null;
    state.pomodoro.phase = phase;
    state.pomodoro.totalMs = state.pomodoro.durations[phase] * 60 * 1000;
    state.pomodoro.remainingMs = state.pomodoro.totalMs;
    saveState();
    renderPomodoroUI();
    updateControlLabels();
    syncWakeLock();
    renderFrame();
  }

  function advancePomodoroPhase(completed = false) {
    const p = state.pomodoro;
    if (completed && p.phase === 'focus') {
      p.completedToday += 1;
      p.minutesToday += p.durations.focus;
      addHistoryEntry('pomodoro', p.durations.focus * 60 * 1000, 'جلسة تركيز مكتملة');
    }

    if (p.phase === 'focus') {
      p.phase = p.round >= 4 ? 'longBreak' : 'shortBreak';
    } else {
      p.round = p.phase === 'longBreak' ? 1 : p.round + 1;
      p.phase = 'focus';
    }

    p.totalMs = p.durations[p.phase] * 60 * 1000;
    p.remainingMs = p.totalMs;
    p.running = Boolean(completed && p.autoStart);
    p.endAt = p.running ? Date.now() + p.remainingMs : null;

    saveState();
    renderPomodoroUI();
    updateControlLabels();
    syncWakeLock();
    renderFrame();
  }

  function renderPomodoroUI() {
    const p = state.pomodoro;
    els.phaseBtns.forEach((btn) => btn.classList.toggle('active', btn.dataset.phase === p.phase));

    els.pomoCompletedToday.textContent = localizeDigits(p.completedToday);
    els.pomoMinutesToday.textContent = `${localizeDigits(p.minutesToday)} د`;
    els.pomoCurrentRound.textContent = localizeDigits(`${p.round} / 4`);
    els.pomoAutoToggle.classList.toggle('is-on', p.autoStart);
    els.pomoAutoToggle.setAttribute('aria-pressed', String(p.autoStart));
    els.pomoAutoToggle.textContent = p.autoStart ? 'مفعّل' : 'معطّل';

    els.pomoFocusInput.value = p.durations.focus;
    els.pomoShortInput.value = p.durations.shortBreak;
    els.pomoLongInput.value = p.durations.longBreak;

    els.sessionDots.innerHTML = '';
    for (let i = 1; i <= 4; i++) {
      const dot = document.createElement('span');
      dot.className = 'session-dot';
      if (i < p.round) dot.classList.add('done');
      else if (i === p.round && p.phase === 'focus') dot.classList.add('current');
      else if (p.phase === 'longBreak') dot.classList.add('done');
      els.sessionDots.appendChild(dot);
    }
  }

  // ── Alarm Handling ───────────────────────────────────────
  function triggerAlarm(source) {
    lastAlarmMode = source;
    if (source === 'pomodoro') {
      const prevPhase = state.pomodoro.phase;
      els.alarmTitle.textContent = prevPhase === 'focus' ? 'أحسنت! انتهت جلسة التركيز' : 'انتهت الاستراحة!';
      els.alarmSubtitle.textContent =
        prevPhase === 'focus' ? 'خذ استراحة قصيرة لتجديد طاقتك.' : 'هل أنت مستعد لبدء جولة تركيز جديدة؟';
      els.alarmSnoozeBtn.hidden = true;
      advancePomodoroPhase(true);
    } else {
      addHistoryEntry('timer', state.timer.durationMs, 'مؤقت تنازلي مكتمل');
      els.alarmTitle.textContent = 'انتهى الوقت!';
      els.alarmSubtitle.textContent = `اكتمل المؤقت (${localizeDigits(formatHMS(state.timer.durationMs))}).`;
      els.alarmSnoozeBtn.hidden = false;
    }

    openModal('alarmModal');
    playAlarmOnce();
    clearInterval(alarmInterval);
    alarmInterval = setInterval(() => playAlarmOnce(), 2600);
    sendDesktopNotification(els.alarmTitle.textContent, els.alarmSubtitle.textContent);
    syncWakeLock();
  }

  function stopAlarm() {
    clearInterval(alarmInterval);
    alarmInterval = null;
    closeModal('alarmModal');
  }

  // ── Controls & Labels Sync (Fixes ALL Play/Pause & Context Icon Bugs!) ──
  function updateControlLabels() {
    const m = state.mode;
    const isRunning =
      (m === 'stopwatch' && state.stopwatch.running) ||
      (m === 'timer' && state.timer.running) ||
      (m === 'pomodoro' && state.pomodoro.running);

    setSvgVisible(els.iconPlay, !isRunning);
    setSvgVisible(els.iconPause, isRunning);
    els.startPauseBtn.setAttribute('aria-label', isRunning ? 'إيقاف مؤقت' : 'بدء');

    setSvgVisible(els.iconLap, m === 'stopwatch');
    setSvgVisible(els.iconPlus, m === 'timer');
    setSvgVisible(els.iconSkip, m === 'pomodoro');

    if (m === 'stopwatch') {
      const elapsed = getStopwatchMs();
      els.contextLabel.textContent = 'لفة';
      els.contextBtn.title = 'تسجيل لفة (L)';
      els.contextBtn.setAttribute('aria-label', 'تسجيل لفة');
      els.contextBtn.disabled = !state.stopwatch.running;
      els.resetBtn.disabled = !state.stopwatch.running && elapsed <= 0 && state.stopwatch.laps.length === 0;
      els.hintContext.innerHTML = '<kbd>L</kbd> لفة';
    } else if (m === 'timer') {
      const rem = getTimerRemainingMs();
      const changed = rem !== state.timer.durationMs || state.timer.running;
      els.contextLabel.innerHTML = '<bdi dir="ltr">+1</bdi> د';
      els.contextBtn.title = 'إضافة دقيقة واحدة (L)';
      els.contextBtn.setAttribute('aria-label', 'إضافة دقيقة واحدة');
      els.contextBtn.disabled = false;
      els.resetBtn.disabled = !changed;
      els.hintContext.innerHTML = '<kbd>L</kbd> <bdi dir="ltr">+1</bdi> دقيقة';
    } else if (m === 'pomodoro') {
      const rem = getPomoRemainingMs();
      els.contextLabel.textContent = 'تخطي';
      els.contextBtn.title = 'تخطي الجولة الحالية (L)';
      els.contextBtn.setAttribute('aria-label', 'تخطي الجولة الحالية');
      els.contextBtn.disabled = false;
      els.resetBtn.disabled = !state.pomodoro.running && rem === state.pomodoro.totalMs;
      els.hintContext.innerHTML = '<kbd>L</kbd> تخطي';
    }
  }

  // ── Main Render Loop ─────────────────────────────────────
  function renderFrame() {
    const now = Date.now();

    if (state.timer.running && state.timer.endAt && now >= state.timer.endAt) {
      state.timer.running = false;
      state.timer.endAt = null;
      state.timer.remainingMs = 0;
      saveState();
      updateControlLabels();
      triggerAlarm('timer');
    }

    if (state.pomodoro.running && state.pomodoro.endAt && now >= state.pomodoro.endAt) {
      state.pomodoro.running = false;
      state.pomodoro.endAt = null;
      state.pomodoro.remainingMs = 0;
      saveState();
      triggerAlarm('pomodoro');
    }

    els.dots.stopwatch.hidden = !state.stopwatch.running;
    els.dots.timer.hidden = !state.timer.running;
    els.dots.pomodoro.hidden = !state.pomodoro.running;

    const d = new Date();
    els.liveClockLabel.textContent = `الساعة الآن ${localizeDigits(`${pad2(d.getHours())}:${pad2(d.getMinutes())}`)}`;

    const m = state.mode;
    els.dialWrapper.classList.remove('is-running', 'is-paused', 'is-warning', 'is-urgent');

    if (m === 'stopwatch') {
      const ms = getStopwatchMs();
      els.saveStopwatchSessionBtn.disabled = ms < 1000;

      const sec = Math.floor(ms / 1000);
      if (state.stopwatch.running && sec !== lastTickSecond.stopwatch) {
        lastTickSecond.stopwatch = sec;
        playTick();
      }

      els.timerEditor.hidden = true;
      els.timeDisplay.hidden = false;
      els.timeDisplay.classList.toggle('no-ms', !state.settings.showMs);
      els.timeSub.hidden = !state.settings.showMs;
      els.timeMain.textContent = localizeDigits(formatHMS(ms));
      els.timeSub.textContent = localizeDigits(`.${pad2(Math.floor((ms % 1000) / 10))}`);

      const ringProgress = ms === 0 ? 0 : (ms % 60000) / 60000 || 1;
      setRingProgress(ringProgress);

      if (state.stopwatch.running) {
        els.dialWrapper.classList.add('is-running');
        els.dialStatusBadge.textContent = 'قيد التشغيل';
        document.title = `${formatHMS(ms)} — ساعة الإيقاف`;
      } else if (ms > 0) {
        els.dialWrapper.classList.add('is-paused');
        els.dialStatusBadge.textContent = 'متوقف مؤقتاً';
        document.title = `⏸ ${formatHMS(ms)} — ميقات`;
      } else {
        els.dialStatusBadge.textContent = 'ساعة إيقاف';
        document.title = 'ميقات — ساعة إيقاف ومؤقت ذكي';
      }

      if (state.stopwatch.laps.length > 0) {
        const curLapMs = Math.max(0, ms - state.stopwatch.laps[0].totalMs);
        const curStr = localizeDigits(formatLapTime(curLapMs, state.settings.showMs));
        els.statCurrentLap.textContent = curStr;
        els.dialMetaText.textContent = `اللفة الحالية: ${curStr}`;
      } else {
        els.dialMetaText.textContent = state.stopwatch.running
          ? 'اضغط L لتسجيل لفة'
          : 'اضغط بدء أو المسافة للتشغيل';
      }
    } else if (m === 'timer') {
      const rem = getTimerRemainingMs();
      const total = Math.max(1, state.timer.durationMs);
      const isIdleEditable = !state.timer.running && rem === state.timer.durationMs;

      const secLeft = Math.ceil(rem / 1000);
      if (state.timer.running && secLeft !== lastTickSecond.timer) {
        lastTickSecond.timer = secLeft;
        playTick();
      }

      els.timerEditor.hidden = !isIdleEditable;
      els.timeDisplay.hidden = isIdleEditable;
      els.timeDisplay.classList.add('no-ms');
      els.timeSub.hidden = true;

      if (!isIdleEditable) els.timeMain.textContent = localizeDigits(formatHMSCeil(rem));
      const frac = state.timer.durationMs === 0 ? 0 : rem / total;
      setRingProgress(frac);

      if (state.timer.running) {
        els.dialWrapper.classList.add('is-running');
        els.dialStatusBadge.textContent = 'جارٍ العد التنازلي';
        const endDate = new Date(Date.now() + rem);
        const endClock = `${pad2(endDate.getHours())}:${pad2(endDate.getMinutes())}`;
        els.dialMetaText.textContent = `ينتهي عند ${localizeDigits(endClock)}`;
        document.title = `${formatHMSCeil(rem)} — المؤقت`;
        if (rem <= 10000) els.dialWrapper.classList.add('is-urgent');
        else if (frac <= 0.1 || rem <= 60000) els.dialWrapper.classList.add('is-warning');
      } else if (rem === 0) {
        els.dialStatusBadge.textContent = 'انتهى الوقت';
        els.dialMetaText.textContent = 'اضغط إعادة لضبط المؤقت من جديد';
        document.title = 'انتهى الوقت! — ميقات';
      } else if (!isIdleEditable) {
        els.dialWrapper.classList.add('is-paused');
        els.dialStatusBadge.textContent = 'متوقف مؤقتاً';
        els.dialMetaText.textContent = `المتبقي ${localizeDigits(Math.round(frac * 100))}%`;
        document.title = `⏸ ${formatHMSCeil(rem)} — ميقات`;
      } else {
        els.dialStatusBadge.textContent = 'مؤقت تنازلي';
        els.dialMetaText.textContent = 'عدّل الوقت مباشرة أو اختر مؤقتاً سريعاً';
        document.title = 'ميقات — المؤقت التنازلي';
      }
    } else if (m === 'pomodoro') {
      const rem = getPomoRemainingMs();
      const total = Math.max(1, state.pomodoro.totalMs);
      const frac = rem / total;
      const phaseNames = { focus: 'جلسة تركيز', shortBreak: 'استراحة قصيرة', longBreak: 'استراحة طويلة' };

      const secLeft = Math.ceil(rem / 1000);
      if (state.pomodoro.running && secLeft !== lastTickSecond.pomodoro) {
        lastTickSecond.pomodoro = secLeft;
        playTick();
      }

      els.timerEditor.hidden = true;
      els.timeDisplay.hidden = false;
      els.timeDisplay.classList.add('no-ms');
      els.timeSub.hidden = true;
      els.timeMain.textContent = localizeDigits(formatHMSCeil(rem));
      setRingProgress(frac);

      if (state.pomodoro.running) {
        els.dialWrapper.classList.add('is-running');
        els.dialStatusBadge.textContent = phaseNames[state.pomodoro.phase];
        document.title = `${formatHMSCeil(rem)} — ${phaseNames[state.pomodoro.phase]}`;
        if (rem <= 10000) els.dialWrapper.classList.add('is-urgent');
      } else if (rem < total) {
        els.dialWrapper.classList.add('is-paused');
        els.dialStatusBadge.textContent = 'متوقف مؤقتاً';
        document.title = `⏸ ${formatHMSCeil(rem)} — التركيز`;
      } else {
        els.dialStatusBadge.textContent = phaseNames[state.pomodoro.phase];
        document.title = 'ميقات — وضع التركيز';
      }
      els.dialMetaText.textContent = `الجولة ${localizeDigits(state.pomodoro.round)} من ${localizeDigits(4)}`;
    } else {
      document.title = 'ميقات — سجل الجلسات';
    }

    rafId = requestAnimationFrame(renderFrame);
  }

  // ── Settings & Theme ─────────────────────────────────────
  function applySettings() {
    const s = state.settings;
    els.html.setAttribute('data-theme', s.theme);
    els.html.setAttribute('data-accent', s.accent);
    els.sessionGoalInput.value = state.sessionGoal || '';

    els.themeBtns.forEach((b) => b.classList.toggle('active', b.dataset.themeOpt === s.theme));
    els.accentBtns.forEach((b) => b.classList.toggle('active', b.dataset.accentOpt === s.accent));

    setSvgVisible(els.iconSoundOn, !s.muted);
    setSvgVisible(els.iconSoundOff, s.muted);
    els.muteBtn.classList.toggle('is-active', s.muted);
    els.muteBtn.setAttribute('aria-pressed', String(s.muted));
    audioEl.volume = s.muted ? 0 : s.musicVolume;

    els.toggleMsBtn.classList.toggle('active', s.showMs);
    els.alarmSoundSelect.value = s.alarmSound;

    els.tickSoundToggle.classList.toggle('is-on', s.tickSound);
    els.tickSoundToggle.setAttribute('aria-pressed', String(s.tickSound));
    els.tickSoundToggle.textContent = s.tickSound ? 'مفعّل' : 'معطّل';

    els.wakeLockToggle.classList.toggle('is-on', s.wakeLock);
    els.wakeLockToggle.setAttribute('aria-pressed', String(s.wakeLock));
    els.wakeLockToggle.textContent = s.wakeLock ? 'مفعّل' : 'معطّل';

    els.arabicDigitsToggle.classList.toggle('is-on', s.arabicDigits);
    els.arabicDigitsToggle.setAttribute('aria-pressed', String(s.arabicDigits));
    els.arabicDigitsToggle.textContent = s.arabicDigits ? '٠١٢٣' : '0123';

    els.musicVolumeSlider.value = s.musicVolume;
    els.musicVolumeLabel.textContent = `${Math.round(s.musicVolume * 100)}%`;
    els.loopBtn.classList.toggle('is-active', s.musicLoop);
    els.loopBtn.setAttribute('aria-pressed', String(s.musicLoop));
    els.shuffleBtn.classList.toggle('is-active', s.musicShuffle);
    els.shuffleBtn.setAttribute('aria-pressed', String(s.musicShuffle));

    if ('Notification' in window) {
      if (Notification.permission === 'granted') {
        els.notifyBtn.textContent = 'مفعّلة ✓';
        els.notifyBtn.classList.add('active');
      } else if (Notification.permission === 'denied') {
        els.notifyBtn.textContent = 'محظورة';
      } else {
        els.notifyBtn.textContent = 'تفعيل الإشعارات';
      }
    } else {
      els.notifyBtn.textContent = 'غير مدعومة';
      els.notifyBtn.disabled = true;
    }

    applyBackground();
    renderLaps();
    renderSavedPresets();
    renderPomodoroUI();
    renderHistory();
  }

  // ── Fullscreen / Zen Mode ────────────────────────────────
  function toggleFullscreen() {
    const active = els.body.classList.toggle('zen-mode');
    if (active) {
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
    } else if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }

  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && els.body.classList.contains('zen-mode')) {
      els.body.classList.remove('zen-mode');
    }
  });

  // ── Modals ───────────────────────────────────────────────
  function openModal(id) {
    const el = $(id);
    if (el) el.hidden = false;
  }

  function closeModal(id) {
    const el = $(id);
    if (el) el.hidden = true;
  }

  function closeAllModals() {
    [els.settingsModal, els.shortcutsModal, els.presetModal, els.musicModal, els.bgModal].forEach(
      (m) => (m.hidden = true)
    );
    if (!els.alarmModal.hidden) stopAlarm();
  }

  // ── Event Bindings ───────────────────────────────────────
  function bindEvents() {
    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);

    els.installAppBtn.addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice.catch(() => {});
      deferredInstallPrompt = null;
      els.installAppBtn.hidden = true;
    });

    els.sessionGoalInput.addEventListener('input', () => {
      state.sessionGoal = els.sessionGoalInput.value;
      saveState();
    });

    els.modeTabs.forEach((tab) => tab.addEventListener('click', () => setMode(tab.dataset.mode)));

    els.startPauseBtn.addEventListener('click', toggleStartPause);
    els.resetBtn.addEventListener('click', resetCurrent);
    els.contextBtn.addEventListener('click', handleContextAction);
    els.fullscreenBtn.addEventListener('click', toggleFullscreen);
    els.zenExitBtn.addEventListener('click', toggleFullscreen);

    // Header actions
    els.musicBtn.addEventListener('click', () => openModal('musicModal'));
    els.bgBtn.addEventListener('click', () => openModal('bgModal'));
    els.settingsBtn.addEventListener('click', () => openModal('settingsModal'));
    els.shortcutsBtn.addEventListener('click', () => openModal('shortcutsModal'));
    els.muteBtn.addEventListener('click', () => {
      state.settings.muted = !state.settings.muted;
      saveState();
      applySettings();
      showToast(state.settings.muted ? 'تم كتم الصوت' : 'تم تشغيل الصوت');
    });

    document.querySelectorAll('.modal-close').forEach((btn) =>
      btn.addEventListener('click', () => closeModal(btn.dataset.close))
    );
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) {
          if (backdrop.id === 'alarmModal') stopAlarm();
          else backdrop.hidden = true;
        }
      });
    });

    // Stopwatch controls
    els.saveStopwatchSessionBtn.addEventListener('click', () => {
      const ms = getStopwatchMs();
      if (ms < 1000) return;
      addHistoryEntry('stopwatch', ms, 'جلسة ساعة إيقاف', state.stopwatch.laps.length);
      showToast('تم حفظ الجلسة في السجل');
    });

    els.toggleMsBtn.addEventListener('click', () => {
      state.settings.showMs = !state.settings.showMs;
      saveState();
      applySettings();
    });

    els.copyLapsBtn.addEventListener('click', async () => {
      const text = [...state.stopwatch.laps]
        .reverse()
        .map((l) => `#${l.num} (${l.label}): ${formatLapTime(l.lapMs, true)} | الكلي: ${formatLapTime(l.totalMs, true)}`)
        .join('\n');
      try {
        await navigator.clipboard.writeText(text);
        showToast('تم نسخ سجل اللفات');
      } catch {
        showToast('تعذّر النسخ التلقائي');
      }
    });

    els.exportLapsBtn.addEventListener('click', () => {
      const blob = new Blob([buildLapsCsv()], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `miqat-laps-${todayKey()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('تم تصدير ملف CSV');
    });

    els.clearLapsBtn.addEventListener('click', () => {
      state.stopwatch.laps = [];
      saveState();
      renderLaps();
      updateControlLabels();
      showToast('تم مسح سجل اللفات');
    });

    // Timer inputs & nudges
    [els.inputHours, els.inputMinutes, els.inputSeconds].forEach((input) => {
      input.addEventListener('focus', () => input.select());
      input.addEventListener('input', () => (input.value = input.value.replace(/\D/g, '').slice(0, 2)));
      input.addEventListener('blur', syncTimerFromInputs);
      input.addEventListener('keydown', (e) => {
        const unit = input === els.inputHours ? 'hours' : input === els.inputMinutes ? 'minutes' : 'seconds';
        if (e.key === 'ArrowUp') { e.preventDefault(); nudgeTimerUnit(unit, 1); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); nudgeTimerUnit(unit, -1); }
        else if (e.key === 'Enter') { syncTimerFromInputs(); input.blur(); toggleStartPause(); }
      });
      input.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          const unit = input === els.inputHours ? 'hours' : input === els.inputMinutes ? 'minutes' : 'seconds';
          nudgeTimerUnit(unit, e.deltaY < 0 ? 1 : -1);
        },
        { passive: false }
      );
    });

    document.querySelectorAll('.unit-nudge').forEach((btn) =>
      btn.addEventListener('click', () => nudgeTimerUnit(btn.dataset.unit, Number(btn.dataset.delta)))
    );

    els.quickPresetsGrid.querySelectorAll('.preset-card').forEach((card) =>
      card.addEventListener('click', () => applyTimerPreset(Number(card.dataset.seconds)))
    );

    els.savePresetBtn.addEventListener('click', () => {
      const secs = Math.round(state.timer.durationMs / 1000);
      if (secs <= 0) { showToast('اضبط مدة أكبر من صفر لحفظها'); return; }
      els.presetPreviewTime.textContent = localizeDigits(formatHMS(secs * 1000));
      els.presetNameInput.value = '';
      openModal('presetModal');
      setTimeout(() => els.presetNameInput.focus(), 60);
    });

    els.presetForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = els.presetNameInput.value.trim();
      const seconds = Math.round(state.timer.durationMs / 1000);
      if (!name || seconds <= 0) return;
      state.timer.savedPresets.push({ id: `${Date.now()}`, name, seconds });
      saveState();
      renderSavedPresets();
      closeModal('presetModal');
      showToast(`تم حفظ "${name}"`);
    });

    // Pomodoro controls
    els.phaseBtns.forEach((btn) => btn.addEventListener('click', () => setPomodoroPhase(btn.dataset.phase)));
    els.pomoAutoToggle.addEventListener('click', () => {
      state.pomodoro.autoStart = !state.pomodoro.autoStart;
      saveState();
      renderPomodoroUI();
    });
    const onDurationChange = () => {
      state.pomodoro.durations.focus = Math.min(120, Math.max(1, Number(els.pomoFocusInput.value) || 25));
      state.pomodoro.durations.shortBreak = Math.min(60, Math.max(1, Number(els.pomoShortInput.value) || 5));
      state.pomodoro.durations.longBreak = Math.min(90, Math.max(1, Number(els.pomoLongInput.value) || 15));
      if (!state.pomodoro.running) {
        state.pomodoro.totalMs = state.pomodoro.durations[state.pomodoro.phase] * 60 * 1000;
        state.pomodoro.remainingMs = state.pomodoro.totalMs;
      }
      saveState();
      renderPomodoroUI();
    };
    [els.pomoFocusInput, els.pomoShortInput, els.pomoLongInput].forEach((inp) =>
      inp.addEventListener('change', onDurationChange)
    );
    els.resetPomoStatsBtn.addEventListener('click', () => {
      state.pomodoro.completedToday = 0;
      state.pomodoro.minutesToday = 0;
      state.pomodoro.round = 1;
      saveState();
      renderPomodoroUI();
      showToast('تم تصفير إحصائيات اليوم');
    });

    // History controls
    els.historyFilters.querySelectorAll('.pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        historyFilter = btn.dataset.filter;
        els.historyFilters.querySelectorAll('.pill-btn').forEach((b) => b.classList.toggle('active', b === btn));
        renderHistory();
      });
    });
    els.exportHistoryBtn.addEventListener('click', () => {
      const blob = new Blob([buildHistoryCsv()], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `miqat-history-${todayKey()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('تم تصدير سجل الجلسات');
    });
    els.clearHistoryBtn.addEventListener('click', () => {
      state.history = [];
      saveState();
      renderHistory();
      showToast('تم مسح سجل الجلسات');
    });

    // Music Studio tabs & player events
    els.musicModalTabs.querySelectorAll('.pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.mtab;
        els.musicModalTabs.querySelectorAll('.pill-btn').forEach((b) => b.classList.toggle('active', b === btn));
        els.musicCustomPane.hidden = tab !== 'custom';
        els.musicAmbientPane.hidden = tab !== 'ambient';
      });
    });

    els.musicFileInput.addEventListener('change', (e) => {
      addAudioFiles(e.target.files);
      e.target.value = '';
    });

    ['dragenter', 'dragover'].forEach((ev) =>
      els.musicDropZone.addEventListener(ev, (e) => { e.preventDefault(); els.musicDropZone.classList.add('dragover'); })
    );
    ['dragleave', 'drop'].forEach((ev) =>
      els.musicDropZone.addEventListener(ev, (e) => { e.preventDefault(); els.musicDropZone.classList.remove('dragover'); })
    );
    els.musicDropZone.addEventListener('drop', (e) => addAudioFiles(e.dataTransfer.files));

    els.playTrackBtn.addEventListener('click', toggleTrackPlay);
    els.miniPlayBtn.addEventListener('click', toggleTrackPlay);
    els.nextTrackBtn.addEventListener('click', playNextTrack);
    els.miniNextBtn.addEventListener('click', playNextTrack);
    els.prevTrackBtn.addEventListener('click', playPrevTrack);
    els.miniPrevBtn.addEventListener('click', playPrevTrack);
    els.miniOpenBtn.addEventListener('click', () => openModal('musicModal'));

    els.shuffleBtn.addEventListener('click', () => {
      state.settings.musicShuffle = !state.settings.musicShuffle;
      saveState();
      applySettings();
    });
    els.loopBtn.addEventListener('click', () => {
      state.settings.musicLoop = !state.settings.musicLoop;
      saveState();
      applySettings();
    });

    els.musicVolumeSlider.addEventListener('input', () => {
      const v = Number(els.musicVolumeSlider.value);
      state.settings.musicVolume = v;
      els.musicVolumeLabel.textContent = `${Math.round(v * 100)}%`;
      if (!state.settings.muted) audioEl.volume = v;
      saveState();
    });

    els.playerSeek.addEventListener('input', () => { isSeeking = true; });
    els.playerSeek.addEventListener('change', () => {
      if (Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
        audioEl.currentTime = (Number(els.playerSeek.value) / 100) * audioEl.duration;
      }
      isSeeking = false;
    });

    els.clearPlaylistBtn.addEventListener('click', async () => {
      audioEl.pause();
      audioEl.src = '';
      tracks.forEach((t) => URL.revokeObjectURL(t.url));
      tracks = [];
      currentTrackIndex = -1;
      if (window.MiqatDB) await window.MiqatDB.clearTracks().catch(() => {});
      els.playerTitle.textContent = 'لم يتم اختيار مقطع';
      els.playerTime.textContent = '00:00 / 00:00';
      renderPlaylist();
      updateMiniPlayer();
      showToast('تم مسح قائمة التشغيل');
    });

    audioEl.addEventListener('play', updateMiniPlayer);
    audioEl.addEventListener('pause', updateMiniPlayer);
    audioEl.addEventListener('ended', playNextTrack);
    audioEl.addEventListener('timeupdate', () => {
      if (!Number.isFinite(audioEl.duration) || audioEl.duration <= 0) return;
      const pct = (audioEl.currentTime / audioEl.duration) * 100;
      if (!isSeeking) els.playerSeek.value = pct.toFixed(1);
      els.miniProgressFill.style.width = `${pct.toFixed(1)}%`;
      els.playerTime.textContent = `${formatTrackTime(audioEl.currentTime)} / ${formatTrackTime(audioEl.duration)}`;
    });

    // Ambient mixer events
    document.querySelectorAll('.ambient-toggle').forEach((btn) =>
      btn.addEventListener('click', () => toggleAmbientChannel(btn.dataset.sound))
    );
    document.querySelectorAll('.ambient-vol').forEach((slider) =>
      slider.addEventListener('input', () => updateAmbientVolume(slider.dataset.sound, Number(slider.value)))
    );

    // Background studio events
    els.bgFileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) addBackgroundImage(e.target.files[0]);
      e.target.value = '';
    });
    els.bgGallery.querySelectorAll('.bg-tile').forEach((tile) => {
      tile.addEventListener('click', () => {
        state.settings.customBgId = null;
        state.settings.bgPreset = tile.dataset.bgOpt;
        saveState();
        applyBackground();
      });
    });
    els.bgBlurSlider.addEventListener('input', () => {
      state.settings.bgBlur = Number(els.bgBlurSlider.value);
      applyBackground();
      saveState();
    });
    els.bgDimSlider.addEventListener('input', () => {
      state.settings.bgDim = Number(els.bgDimSlider.value);
      applyBackground();
      saveState();
    });

    // Settings events
    els.themeBtns.forEach((btn) =>
      btn.addEventListener('click', () => { state.settings.theme = btn.dataset.themeOpt; saveState(); applySettings(); })
    );
    els.accentBtns.forEach((btn) =>
      btn.addEventListener('click', () => { state.settings.accent = btn.dataset.accentOpt; saveState(); applySettings(); })
    );
    els.alarmSoundSelect.addEventListener('change', () => {
      state.settings.alarmSound = els.alarmSoundSelect.value;
      saveState();
    });
    els.testSoundBtn.addEventListener('click', () => {
      if (state.settings.muted) { showToast('الصوت مكتوم — فعّله أولاً للتجربة'); return; }
      playAlarmOnce(els.alarmSoundSelect.value);
    });
    els.tickSoundToggle.addEventListener('click', () => {
      state.settings.tickSound = !state.settings.tickSound;
      saveState();
      applySettings();
    });
    els.wakeLockToggle.addEventListener('click', () => {
      state.settings.wakeLock = !state.settings.wakeLock;
      saveState();
      applySettings();
      syncWakeLock();
      showToast(state.settings.wakeLock ? 'سيتم إبقاء الشاشة مضاءة أثناء التشغيل' : 'تم تعطيل إبقاء الشاشة');
    });
    els.arabicDigitsToggle.addEventListener('click', () => {
      state.settings.arabicDigits = !state.settings.arabicDigits;
      saveState();
      applySettings();
    });
    els.notifyBtn.addEventListener('click', async () => {
      if (!('Notification' in window)) return;
      const perm = await Notification.requestPermission();
      applySettings();
      if (perm === 'granted') showToast('تم تفعيل إشعارات المتصفح');
    });

    // Alarm modal
    els.alarmDismissBtn.addEventListener('click', stopAlarm);
    els.alarmSnoozeBtn.addEventListener('click', () => {
      stopAlarm();
      if (lastAlarmMode === 'timer') {
        state.timer.remainingMs = 5 * 60 * 1000;
        state.timer.endAt = Date.now() + state.timer.remainingMs;
        state.timer.running = true;
        saveState();
        updateControlLabels();
        showToast('تم تأجيل المؤقت 5 دقائق');
      }
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName) || '';
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === 'Escape') {
        closeAllModals();
        if (els.body.classList.contains('zen-mode')) toggleFullscreen();
        return;
      }

      if (isTyping || e.ctrlKey || e.metaKey || e.altKey) return;

      const k = e.key.toLowerCase();
      if (e.code === 'Space') { e.preventDefault(); toggleStartPause(); }
      else if (k === 'l') handleContextAction();
      else if (k === 'r') resetCurrent();
      else if (k === 'f') toggleFullscreen();
      else if (k === 'p') openModal('musicModal');
      else if (k === 'b') openModal('bgModal');
      else if (k === 'm') els.muteBtn.click();
      else if (k === '1') setMode('stopwatch');
      else if (k === '2') setMode('timer');
      else if (k === '3') setMode('pomodoro');
      else if (k === '4') setMode('history');
      else if (e.key === '?') openModal('shortcutsModal');
    });
  }

  // ── Init ─────────────────────────────────────────────────
  function init() {
    buildDialTicks();
    updateOnlineStatus();
    registerServiceWorker();
    applySettings();
    setMode(state.mode);
    bindEvents();
    loadTracksFromDb();
    loadBackgroundsFromDb();
    syncWakeLock();
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(renderFrame);
  }

  init();
})();
