(() => {
  "use strict";

  const STORAGE_KEY = "daybreak.state.v1";
  const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const DAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const SOUND_NAMES = { sunrise: "Sunrise", chime: "Chime", pulse: "Pulse" };
  const VALID_SOUNDS = Object.keys(SOUND_NAMES);
  const REPEAT_PRESETS = {
    once: [],
    weekdays: [1, 2, 3, 4, 5],
    weekends: [0, 6],
    everyday: [0, 1, 2, 3, 4, 5, 6],
  };
  const dayOrder = [1, 2, 3, 4, 5, 6, 0];

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const els = {
    clock: $("#clock"),
    clockTime: $("#clockTime"),
    clockPeriod: $("#clockPeriod"),
    clockSeconds: $("#clockSeconds"),
    greeting: $("#greeting"),
    heroDate: $("#heroDate"),
    nextAlarmCard: $("#nextAlarmCard"),
    nextAlarmTitle: $("#nextAlarmTitle"),
    nextAlarmMeta: $("#nextAlarmMeta"),
    nextAlarmJump: $("#nextAlarmJump"),
    heroStatus: $("#heroStatus"),
    heroStatusText: $(".status-text"),
    alarmSummary: $("#alarmSummary"),
    alarmList: $("#alarmList"),
    emptyState: $("#emptyState"),
    addAlarmBtn: $("#addAlarmBtn"),
    emptyAddBtn: $("#emptyAddBtn"),
    installBtn: $("#installBtn"),
    settingsBtn: $("#settingsBtn"),
    howItWorksBtn: $("#howItWorksBtn"),

    alarmOverlay: $("#alarmOverlay"),
    alarmSheet: $("#alarmSheet"),
    closeAlarmBtn: $("#closeAlarmBtn"),
    alarmForm: $("#alarmForm"),
    alarmTime: $("#alarmTime"),
    alarmLabel: $("#alarmLabel"),
    sheetEyebrow: $("#sheetEyebrow"),
    sheetTitle: $("#sheetTitle"),
    saveAlarmLabel: $("#saveAlarmLabel"),
    deleteAlarmBtn: $("#deleteAlarmBtn"),
    quickRepeats: $("#quickRepeats"),
    dayPicker: $("#dayPicker"),
    soundGrid: $("#soundGrid"),
    soundHint: $("#soundHint"),
    vibrateToggle: $("#vibrateToggle"),
    snoozeSelect: $("#snoozeSelect"),

    settingsOverlay: $("#settingsOverlay"),
    settingsSheet: $("#settingsSheet"),
    closeSettingsBtn: $("#closeSettingsBtn"),
    hour24Toggle: $("#hour24Toggle"),
    volumeRange: $("#volumeRange"),
    volumeValue: $("#volumeValue"),
    notificationStatus: $("#notificationStatus"),
    notificationBtn: $("#notificationBtn"),
    wakeLockToggle: $("#wakeLockToggle"),
    testAlarmBtn: $("#testAlarmBtn"),
    clearAllBtn: $("#clearAllBtn"),

    infoOverlay: $("#infoOverlay"),
    closeInfoBtn: $("#closeInfoBtn"),
    infoDoneBtn: $("#infoDoneBtn"),

    installOverlay: $("#installOverlay"),
    closeInstallBtn: $("#closeInstallBtn"),
    installSteps: $("#installSteps"),
    installNote: $("#installNote"),
    installNowBtn: $("#installNowBtn"),

    ringScreen: $("#ringScreen"),
    ringClock: $("#ringClock"),
    ringLabel: $("#ringLabel"),
    ringTime: $("#ringTime"),
    ringRepeat: $("#ringRepeat"),
    snoozeBtn: $("#snoozeBtn"),
    snoozeLabel: $("#snoozeLabel"),
    stopBtn: $("#stopBtn"),
    ringActions: $("#ringActions"),

    toast: $("#toast"),
    toastMessage: $("#toastMessage"),
    toastAction: $("#toastAction"),
  };

  let state = loadState();
  let activeRinging = null;
  let editingId = null;
  let draft = null;
  let currentOverlay = null;
  let lastFocused = null;
  let deferredInstallPrompt = null;
  let toastTimer = null;
  let toastActionHandler = null;
  let previewUiTimer = null;
  let lastPreviewSound = null;
  let lastPreviewAt = 0;
  let notificationPromptShown = false;
  let vibrationTimer = null;
  let wakeLock = null;
  let wakeLockWanted = false;
  let wakeLockRequest = null;
  let clearArmed = false;
  let clearTimer = null;
  let firstRender = true;
  let newAlarmId = null;
  let currentMood = "";
  let lastClockText = "";
  let lastNextText = "";
  let lastNotificationState = "";
  let activeNotificationTag = null;

  /* ------------------------------------------------------------------
     Helpers
  ------------------------------------------------------------------ */

  function pad(value) {
    return String(value).padStart(2, "0");
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function uid() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return `a-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => {
      const map = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
      return map[char];
    });
  }

  function aboutTwelveHour() {
    try {
      const formatted = new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions();
      return formatted.hour12 !== false;
    } catch {
      return true;
    }
  }

  function normalizeAlarm(raw) {
    if (!raw || typeof raw.time !== "string" || !/^\d{1,2}:\d{2}$/.test(raw.time)) return null;
    const [hour, minute] = raw.time.split(":").map(Number);
    if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
      return null;
    }
    const days = Array.isArray(raw.days)
      ? [...new Set(raw.days.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))].sort((a, b) => a - b)
      : [];
    return {
      id: typeof raw.id === "string" && raw.id ? raw.id : uid(),
      time: `${pad(hour)}:${pad(minute)}`,
      label: typeof raw.label === "string" ? raw.label.slice(0, 32) : "",
      days,
      enabled: raw.enabled !== false,
      sound: VALID_SOUNDS.includes(raw.sound) ? raw.sound : "sunrise",
      vibrate: raw.vibrate !== false,
      snooze: [5, 10, 15, 20].includes(Number(raw.snooze)) ? Number(raw.snooze) : 5,
      lastFired: typeof raw.lastFired === "string" ? raw.lastFired : null,
    };
  }

  function loadState() {
    const fallback = {
      alarms: [],
      snoozes: [],
      activeAlert: null,
      settings: {
        hour24: !aboutTwelveHour(),
        volume: 75,
        wakeLock: true,
      },
    };

    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      const alarms = Array.isArray(parsed.alarms) ? parsed.alarms.map(normalizeAlarm).filter(Boolean) : [];
      const snoozes = Array.isArray(parsed.snoozes)
        ? parsed.snoozes
            .filter(
              (item) =>
                item &&
                typeof item.alarmId === "string" &&
                Number.isFinite(Number(item.at)) &&
                Number(item.at) > 0
            )
            .map((item) => ({
              id: typeof item.id === "string" ? item.id : uid(),
              alarmId: item.alarmId,
              at: Number(item.at),
            }))
        : [];

      const settings = {
        ...fallback.settings,
        ...(parsed.settings && typeof parsed.settings === "object" ? parsed.settings : {}),
      };

      const activeAlert =
        parsed.activeAlert &&
        typeof parsed.activeAlert.alarmId === "string" &&
        Number.isFinite(Number(parsed.activeAlert.startedAt))
          ? {
              alarmId: parsed.activeAlert.alarmId,
              isSnooze: parsed.activeAlert.isSnooze === true,
              startedAt: Number(parsed.activeAlert.startedAt),
            }
          : null;

      return {
        alarms,
        snoozes,
        activeAlert,
        settings: {
          hour24: Boolean(settings.hour24),
          volume: clamp(Number(settings.volume) || 0, 0, 100),
          wakeLock: settings.wakeLock !== false,
        },
      };
    } catch {
      return fallback;
    }
  }

  let persistWarned = false;
  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      if (!persistWarned) {
        persistWarned = true;
        showToast("Couldn’t save on this device. Check your browser storage settings.");
      }
    }
  }

  function dateKey(date) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  function timeParts(value) {
    const [hour, minute] = value.split(":").map(Number);
    return { hour, minute };
  }

  function clockParts(date) {
    const hour24 = state.settings.hour24;
    let hour = date.getHours();
    let period = "";
    if (!hour24) {
      period = hour >= 12 ? "PM" : "AM";
      hour = hour % 12 || 12;
    }
    const main = `${hour24 ? pad(hour) : hour}:${pad(date.getMinutes())}`;
    return { main, period, seconds: pad(date.getSeconds()), label: `${main}${period ? ` ${period}` : ""}` };
  }

  function timeLabel(value, useHour24 = state.settings.hour24) {
    const { hour, minute } = timeParts(value);
    let displayHour = hour;
    let period = "";
    if (!useHour24) {
      period = hour >= 12 ? "PM" : "AM";
      displayHour = hour % 12 || 12;
    }
    const main = `${useHour24 ? pad(displayHour) : displayHour}:${pad(minute)}`;
    return { main, period, label: `${main}${period ? ` ${period}` : ""}` };
  }

  function formatDuration(milliseconds) {
    const totalMinutes = Math.max(0, Math.round(milliseconds / 60000));
    if (totalMinutes <= 0) return "less than a minute";
    const days = Math.floor(totalMinutes / 1440);
    const hours = Math.floor((totalMinutes % 1440) / 60);
    const minutes = totalMinutes % 60;
    if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
    if (hours > 0) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
    return `${minutes} min`;
  }

  function repeatSummary(days) {
    if (!days.length) return "Once";
    if (days.length === 7) return "Every day";
    const sorted = [...days].sort((a, b) => a - b);
    if (sorted.join(",") === "1,2,3,4,5") return "Weekdays";
    if (sorted.join(",") === "0,6") return "Weekends";
    return dayOrder.filter((day) => days.includes(day)).map((day) => DAY_SHORT[day]).join(", ");
  }

  function repeatPreset(days) {
    const sorted = [...days].sort((a, b) => a - b).join(",");
    for (const [key, preset] of Object.entries(REPEAT_PRESETS)) {
      if ([...preset].sort((a, b) => a - b).join(",") === sorted) return key;
    }
    return null;
  }

  function alarmName(alarm) {
    return alarm.label || "Alarm";
  }

  function occurrenceOn(date, time) {
    const { hour, minute } = timeParts(time);
    const occurrence = new Date(date);
    occurrence.setHours(hour, minute, 0, 0);
    return occurrence;
  }

  function nextOccurrence(alarm, from = new Date()) {
    const { hour, minute } = timeParts(alarm.time);
    for (let offset = 0; offset <= 8; offset += 1) {
      const candidate = new Date(from);
      candidate.setDate(candidate.getDate() + offset);
      candidate.setHours(hour, minute, 0, 0);
      if (candidate.getTime() <= from.getTime()) continue;
      if (alarm.days.length && !alarm.days.includes(candidate.getDay())) continue;
      return candidate;
    }
    return null;
  }

  function occurrenceDayLabel(date, now = new Date()) {
    const difference = Math.round((startOfDay(date) - startOfDay(now)) / 86400000);
    if (difference === 0) return "Today";
    if (difference === 1) return "Tomorrow";
    if (difference > 1 && difference < 7) {
      return new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(date);
    }
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(date);
  }

  function getNextCandidate(now = new Date()) {
    let best = null;
    for (const alarm of state.alarms) {
      if (!alarm.enabled) continue;
      const at = nextOccurrence(alarm, now);
      if (at && (!best || at.getTime() < best.at.getTime())) {
        best = { alarm, at, isSnooze: false };
      }
    }
    for (const snooze of state.snoozes) {
      if (snooze.at <= now.getTime()) continue;
      const alarm = state.alarms.find((item) => item.id === snooze.alarmId);
      if (!alarm || !alarm.enabled) continue;
      if (!best || snooze.at < best.at.getTime()) {
        best = { alarm, at: new Date(snooze.at), isSnooze: true, snoozeId: snooze.id };
      }
    }
    return best;
  }

  function defaultAlarmTime() {
    const date = new Date();
    date.setMinutes(0, 0, 0);
    date.setHours(date.getHours() + 1);
    return `${pad(date.getHours())}:00`;
  }

  function suppressCurrentMinute(alarm) {
    const now = new Date();
    const { hour, minute } = timeParts(alarm.time);
    if (now.getHours() !== hour || now.getMinutes() !== minute) return;
    if (now.getSeconds() < 3) return;
    if (alarm.days.length && !alarm.days.includes(now.getDay())) return;
    alarm.lastFired = `${dateKey(now)}T${alarm.time}`;
  }

  /* ------------------------------------------------------------------
     Sound engine (all sounds are synthesized, so the app stays offline)
  ------------------------------------------------------------------ */

  const AudioEngine = (() => {
    let context = null;
    let master = null;
    let session = null;
    let timer = null;
    let previewTimer = null;
    let currentSound = null;

    const patterns = {
      sunrise: {
        interval: 0.36,
        play(time, step) {
          const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 659.25];
          const frequency = notes[step % notes.length];
          tone(time, frequency, 1.55, "sine", 0.15);
          tone(time, frequency * 2.004, 0.8, "sine", 0.025);
          if (step % 6 === 0) {
            tone(time, 130.81, 2.7, "sine", 0.038);
            tone(time, 196, 2.4, "sine", 0.02);
          }
        },
      },
      chime: {
        interval: 0.62,
        play(time, step) {
          const notes = [1046.5, 1318.51, 1567.98, 2093, 1567.98, 1318.51];
          const frequency = notes[step % notes.length];
          tone(time, frequency, 1.35, "triangle", 0.075);
          tone(time, frequency * 0.5, 1.5, "sine", 0.035);
          tone(time, frequency * 2.002, 0.55, "sine", 0.018);
        },
      },
      pulse: {
        interval: 0.58,
        play(time, step) {
          const pair = step % 2 ? [739.99, 987.77] : [880, 1174.66];
          tone(time, pair[0], 0.13, "square", 0.028);
          tone(time + 0.19, pair[1], 0.13, "square", 0.028);
          tone(time, pair[0] / 2, 0.23, "sine", 0.032);
        },
      },
    };

    function ensure() {
      if (!context) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return null;
        context = new AudioContextClass();
        master = context.createGain();
        master.gain.value = masterVolume();
        master.connect(context.destination);
      }
      if (context.state === "suspended") {
        context.resume().catch(() => {});
      }
      return context;
    }

    function masterVolume() {
      const normalized = clamp(Number(state.settings.volume) || 0, 0, 100) / 100;
      return Math.pow(normalized, 1.35) * 0.68;
    }

    function setVolume() {
      if (!context || !master) return;
      master.gain.setTargetAtTime(masterVolume(), context.currentTime, 0.05);
    }

    function tone(time, frequency, duration, type, peak) {
      if (!context || !session) return;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const filter = context.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 4200;

      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, time);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), time + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

      oscillator.connect(gain);
      gain.connect(filter);
      filter.connect(session);
      oscillator.start(time);
      oscillator.stop(time + duration + 0.06);
    }

    function start(sound = "sunrise", { preview = false } = {}) {
      stop();
      if (!patterns[sound]) sound = "sunrise";
      const ctx = ensure();
      if (!ctx) return false;

      session = ctx.createGain();
      session.gain.setValueAtTime(0.0001, ctx.currentTime);
      session.gain.exponentialRampToValueAtTime(1, ctx.currentTime + 0.25);
      session.connect(master);
      currentSound = sound;

      let nextTime = ctx.currentTime + 0.08;
      let step = 0;
      const pattern = patterns[sound];

      const pump = () => {
        if (!context || !session) return;
        while (nextTime < context.currentTime + 0.5) {
          pattern.play(nextTime, step);
          nextTime += pattern.interval;
          step += 1;
        }
      };

      pump();
      timer = window.setInterval(pump, 120);

      if (preview) {
        previewTimer = window.setTimeout(() => stop(), 4300);
      }
      return true;
    }

    function stop() {
      if (timer) {
        window.clearInterval(timer);
        timer = null;
      }
      if (previewTimer) {
        window.clearTimeout(previewTimer);
        previewTimer = null;
      }
      if (session && context) {
        const dyingSession = session;
        session = null;
        try {
          dyingSession.gain.cancelScheduledValues(context.currentTime);
          dyingSession.gain.setTargetAtTime(0.0001, context.currentTime, 0.035);
        } catch {
          /* already closed */
        }
        window.setTimeout(() => {
          try {
            dyingSession.disconnect();
          } catch {
            /* no-op */
          }
        }, 450);
      }
      currentSound = null;
    }

    function unlock() {
      const ctx = ensure();
      if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
    }

    function isPlaying() {
      return Boolean(session);
    }

    return { start, stop, setVolume, unlock, isPlaying, get sound() { return currentSound; } };
  })();

  /* ------------------------------------------------------------------
     Clock & next alarm
  ------------------------------------------------------------------ */

  function greetingFor(hour) {
    if (hour >= 5 && hour < 12) return "Good morning";
    if (hour >= 12 && hour < 17) return "Good afternoon";
    if (hour >= 17 && hour < 21) return "Good evening";
    return "Good night";
  }

  function moodFor(hour) {
    if (hour >= 5 && hour < 11) return "morning";
    if (hour >= 11 && hour < 17) return "day";
    if (hour >= 17 && hour < 21) return "evening";
    return "night";
  }

  function updateClock(now = new Date()) {
    const parts = clockParts(now);
    const hourText = `${parts.main}|${parts.period}|${parts.seconds}`;
    if (hourText !== lastClockText) {
      lastClockText = hourText;
      els.clockTime.textContent = parts.main;
      els.clockPeriod.textContent = parts.period;
      els.clockSeconds.textContent = parts.seconds;
      els.clock.setAttribute(
        "aria-label",
        `Current time ${parts.main}:${parts.seconds}${parts.period ? ` ${parts.period}` : ""}`
      );
    }

    const mood = moodFor(now.getHours());
    if (mood !== currentMood) {
      currentMood = mood;
      document.body.dataset.mood = mood;
    }

    els.greeting.textContent = greetingFor(now.getHours());
    els.heroDate.textContent = new Intl.DateTimeFormat(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
    }).format(now);

    if (activeRinging) {
      els.ringClock.textContent = parts.label;
    }
  }

  function updateSummary() {
    const total = state.alarms.length;
    const active = state.alarms.filter((alarm) => alarm.enabled).length;
    const paused = total - active;

    if (!total) {
      els.alarmSummary.textContent = "Nothing scheduled yet";
    } else if (!active) {
      els.alarmSummary.textContent = `${paused} alarm${paused === 1 ? "" : "s"} paused`;
    } else {
      els.alarmSummary.textContent = `${active} active alarm${active === 1 ? "" : "s"}${paused ? ` · ${paused} paused` : ""}`;
    }

    const snoozed = state.snoozes.some((snooze) => snooze.at > Date.now());
    els.heroStatusText.textContent = active ? (snoozed ? "Snoozed · waiting" : "Armed and waiting") : "All quiet";
    els.heroStatus.classList.toggle("is-armed", active > 0);
  }

  function updateNextAlarm(now = new Date()) {
    const next = getNextCandidate(now);
    const previous = lastNextText;

    if (!next) {
      els.nextAlarmCard.classList.add("is-empty");
      if (state.alarms.length) {
        els.nextAlarmTitle.textContent = "No alarms armed";
        els.nextAlarmMeta.textContent = "Turn one on to wake up on your terms.";
        els.nextAlarmJump.setAttribute("aria-label", "View your alarms");
      } else {
        els.nextAlarmTitle.textContent = "No alarms set";
        els.nextAlarmMeta.textContent = "Add an alarm to start tomorrow on your terms.";
        els.nextAlarmJump.setAttribute("aria-label", "Create an alarm");
      }
      lastNextText = "empty";
      return;
    }

    els.nextAlarmCard.classList.remove("is-empty");
    const difference = Math.max(0, next.at.getTime() - now.getTime());
    const title =
      difference < 45000
        ? "In less than a minute"
        : difference < 60000
          ? "In about a minute"
          : `In ${formatDuration(difference)}`;
    const time = next.isSnooze ? clockParts(next.at) : timeLabel(next.alarm.time);
    const meta = next.isSnooze
      ? `Snoozed until ${time.label} · ${alarmName(next.alarm)}`
      : `${occurrenceDayLabel(next.at, now)} · ${time.label} · ${alarmName(next.alarm)}`;

    const key = `${title}|${meta}`;
    if (key !== previous) {
      els.nextAlarmTitle.textContent = title;
      els.nextAlarmMeta.textContent = meta;
      lastNextText = key;
    }
    els.nextAlarmJump.setAttribute("aria-label", "View your alarms");
  }

  function renderRepeatChoices() {
    if (!draft) return;
    for (const button of $$("[data-day]", els.dayPicker)) {
      const active = draft.days.includes(Number(button.dataset.day));
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    }
    const preset = repeatPreset(draft.days);
    for (const chip of $$("[data-repeat]", els.quickRepeats)) {
      const active = chip.dataset.repeat === preset;
      chip.classList.toggle("is-active", active);
      chip.setAttribute("aria-pressed", String(active));
    }
  }

  function renderAlarms({ animate = false } = {}) {
    const sorted = [...state.alarms].sort((a, b) => a.time.localeCompare(b.time) || a.id.localeCompare(b.id));
    els.emptyState.hidden = sorted.length > 0;
    els.alarmList.hidden = sorted.length === 0;

    if (!sorted.length) {
      els.alarmList.innerHTML = "";
      firstRender = false;
      return;
    }

    els.alarmList.innerHTML = sorted
      .map((alarm, index) => {
        const time = timeLabel(alarm.time);
        const meta = repeatSummary(alarm.days);
        const isNew = animate && newAlarmId === alarm.id;
        const entering = firstRender ? "is-entering" : "";
        const classes = [
          "alarm-card",
          alarm.enabled ? "" : "is-off",
          entering,
          isNew ? "is-new" : "",
        ]
          .filter(Boolean)
          .join(" ");
        const name = escapeHtml(alarmName(alarm));
        const label = escapeHtml(meta);
        const sound = escapeHtml(SOUND_NAMES[alarm.sound]);
        return `
          <div class="${classes}" role="listitem" data-id="${escapeHtml(alarm.id)}" style="--i:${index}">
            <button class="alarm-main" type="button" data-action="edit">
              <span class="alarm-time">
                <span>${time.main}</span>
                ${time.period ? `<span class="ampm">${time.period}</span>` : ""}
              </span>
              <span class="alarm-info">
                <span class="alarm-label">${name}</span>
                <span class="alarm-meta">
                  <svg class="icon" aria-hidden="true"><use href="#i-repeat" /></svg>
                  <span>${label}</span>
                  <span class="meta-dot" aria-hidden="true"></span>
                  <span class="sound-tag">${sound}</span>
                </span>
              </span>
              <span class="sr-only">Edit alarm</span>
            </button>
            <div class="alarm-controls">
              <button class="alarm-edit" type="button" data-action="edit" aria-label="Edit alarm">
                <svg class="icon" aria-hidden="true"><use href="#i-chevron" /></svg>
              </button>
              <label class="switch" title="${alarm.enabled ? "Pause" : "Turn on"} ${escapeHtml(time.label)} alarm">
                <input type="checkbox" data-action="toggle" ${alarm.enabled ? "checked" : ""} aria-label="Turn ${alarm.enabled ? "off" : "on"} ${escapeHtml(time.label)} alarm" />
                <span class="switch-track"><span class="switch-thumb"></span></span>
              </label>
            </div>
          </div>
        `;
      })
      .join("");

    firstRender = false;
    newAlarmId = null;
  }

  /* ------------------------------------------------------------------
     Toast
  ------------------------------------------------------------------ */

  function hideToast() {
    if (toastTimer) {
      window.clearTimeout(toastTimer);
      toastTimer = null;
    }
    els.toast.classList.remove("is-visible");
    window.setTimeout(() => {
      if (!els.toast.classList.contains("is-visible")) els.toast.hidden = true;
    }, 280);
  }

  function showToast(message, { actionLabel = "", onAction = null, duration = 3400 } = {}) {
    if (toastTimer) window.clearTimeout(toastTimer);
    els.toastMessage.textContent = message;
    toastActionHandler = onAction;
    if (actionLabel) {
      els.toastAction.textContent = actionLabel;
      els.toastAction.hidden = false;
    } else {
      els.toastAction.hidden = true;
    }
    els.toast.hidden = false;
    requestAnimationFrame(() => els.toast.classList.add("is-visible"));
    toastTimer = window.setTimeout(hideToast, duration);
  }

  /* ------------------------------------------------------------------
     Overlays
  ------------------------------------------------------------------ */

  function syncBodyLock() {
    document.body.classList.toggle("is-locked", Boolean(currentOverlay) || Boolean(activeRinging));
  }

  function openOverlay(overlay) {
    if (!overlay) return;
    hideToast();
    if (currentOverlay && currentOverlay !== overlay) {
      currentOverlay.classList.remove("is-open");
      currentOverlay.hidden = true;
    } else {
      lastFocused = document.activeElement;
    }
    currentOverlay = overlay;
    overlay.hidden = false;
    syncBodyLock();
    overlay.querySelector(".sheet")?.setAttribute("tabindex", "-1");
    requestAnimationFrame(() => {
      overlay.classList.add("is-open");
      const sheet = overlay.querySelector(".sheet");
      window.setTimeout(() => sheet?.focus({ preventScroll: true }), 100);
    });
  }

  function closeOverlay(overlay = currentOverlay, { restoreFocus = true } = {}) {
    if (!overlay) return;
    overlay.classList.remove("is-open");
    if (currentOverlay === overlay) currentOverlay = null;
    window.setTimeout(() => {
      if (!overlay.classList.contains("is-open")) overlay.hidden = true;
    }, 360);
    syncBodyLock();
    if (restoreFocus && lastFocused && typeof lastFocused.focus === "function") {
      const target = lastFocused;
      window.setTimeout(() => {
        if (!currentOverlay && document.contains(target)) target.focus({ preventScroll: true });
      }, 380);
    }
  }

  function hideAllOverlays() {
    for (const overlay of $$(".sheet-overlay")) {
      overlay.classList.remove("is-open");
      overlay.hidden = true;
    }
    currentOverlay = null;
    syncBodyLock();
  }

  function trapFocus(event) {
    if (event.key !== "Tab") return;
    const root = currentOverlay || (activeRinging ? els.ringScreen : null);
    if (!root) return;
    const focusable = $$(
      'button:not([hidden]):not([disabled]), [href], input:not([type="hidden"]):not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      root
    ).filter((element) => element.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /* ------------------------------------------------------------------
     Alarm editor
  ------------------------------------------------------------------ */

  function stopPreview() {
    if (previewUiTimer) {
      window.clearTimeout(previewUiTimer);
      previewUiTimer = null;
    }
    for (const card of $$(".sound-card")) card.classList.remove("is-previewing");
    lastPreviewSound = null;
    if (!activeRinging) AudioEngine.stop();
    els.soundHint.textContent = "Tap a sound to hear it.";
  }

  function previewSound(sound) {
    if (!VALID_SOUNDS.includes(sound)) return;
    const now = Date.now();
    if (sound === lastPreviewSound && now - lastPreviewAt < 160) return;
    lastPreviewSound = sound;
    lastPreviewAt = now;

    for (const card of $$(".sound-card")) {
      card.classList.toggle("is-previewing", card.dataset.sound === sound);
    }
    els.soundHint.textContent = `Playing ${SOUND_NAMES[sound]} — tap another to compare.`;
    AudioEngine.start(sound, { preview: true });
    if (previewUiTimer) window.clearTimeout(previewUiTimer);
    previewUiTimer = window.setTimeout(() => {
      for (const card of $$(".sound-card")) card.classList.remove("is-previewing");
      els.soundHint.textContent = "Tap a sound to hear it.";
      previewUiTimer = null;
    }, 4400);
  }

  function openAlarmEditor(alarm = null) {
    stopPreview();
    editingId = alarm ? alarm.id : null;
    draft = alarm
      ? { ...alarm, days: [...alarm.days] }
      : {
          time: defaultAlarmTime(),
          label: "",
          days: [],
          sound: "sunrise",
          vibrate: true,
          snooze: 5,
        };

    els.sheetEyebrow.textContent = alarm ? "Edit alarm" : "New alarm";
    els.sheetTitle.textContent = alarm ? "Fine-tune it" : "Set a time";
    els.saveAlarmLabel.textContent = alarm ? "Update alarm" : "Save alarm";
    els.deleteAlarmBtn.hidden = !alarm;
    els.alarmTime.value = draft.time;
    els.alarmLabel.value = draft.label;
    els.vibrateToggle.checked = draft.vibrate;
    els.snoozeSelect.value = String(draft.snooze);
    els.soundHint.textContent = "Tap a sound to hear it.";
    const soundInput = $(`input[name="sound"][value="${draft.sound}"]`, els.soundGrid);
    if (soundInput) soundInput.checked = true;

    renderRepeatChoices();
    openOverlay(els.alarmOverlay);
  }

  function saveAlarm(event) {
    event.preventDefault();
    if (!draft) return;
    stopPreview();

    const time = els.alarmTime.value;
    if (!/^\d{2}:\d{2}$/.test(time)) {
      showToast("Choose a time for your alarm.");
      els.alarmTime.focus();
      return;
    }

    const label = els.alarmLabel.value.trim().slice(0, 32);
    const sound = $('input[name="sound"]:checked', els.soundGrid)?.value || "sunrise";
    const vibrate = els.vibrateToggle.checked;
    const snooze = Number(els.snoozeSelect.value) || 5;
    const days = [...draft.days].sort((a, b) => a - b);
    const wasEditing = Boolean(editingId);
    let alarm = null;

    if (editingId) {
      alarm = state.alarms.find((item) => item.id === editingId) || null;
    }

    if (alarm) {
      const timingChanged = alarm.time !== time || alarm.days.join(",") !== days.join(",");
      alarm.time = time;
      alarm.label = label;
      alarm.days = days;
      alarm.sound = sound;
      alarm.vibrate = vibrate;
      alarm.snooze = snooze;
      if (timingChanged) {
        alarm.lastFired = null;
        suppressCurrentMinute(alarm);
      }
    } else {
      alarm = {
        id: uid(),
        time,
        label,
        days,
        enabled: true,
        sound,
        vibrate,
        snooze,
        lastFired: null,
      };
      suppressCurrentMinute(alarm);
      state.alarms.push(alarm);
      newAlarmId = alarm.id;
    }

    const previousSnoozes = state.snoozes;
    state.snoozes = previousSnoozes.filter((snoozeItem) => {
      const related = state.alarms.find((item) => item.id === snoozeItem.alarmId);
      return Boolean(related && related.enabled);
    });

    persist();
    closeOverlay(els.alarmOverlay);
    renderAlarms({ animate: true });
    updateSummary();
    updateNextAlarm();
    syncWakeLock();

    const timeText = timeLabel(time).label;
    showToast(wasEditing ? `Alarm updated · ${timeText}` : `Alarm set for ${timeText}`);

    if (
      !wasEditing &&
      !notificationPromptShown &&
      "Notification" in window &&
      Notification.permission === "default"
    ) {
      notificationPromptShown = true;
      window.setTimeout(() => {
        if (!activeRinging && !currentOverlay) {
          showToast("Want a nudge when an alarm rings?", {
            actionLabel: "Enable",
            duration: 7000,
            onAction: requestNotifications,
          });
        }
      }, 3700);
    }
  }

  function deleteAlarmById(id, { allowUndo = true } = {}) {
    const index = state.alarms.findIndex((alarm) => alarm.id === id);
    if (index < 0) return;
    const removed = state.alarms[index];
    const removedSnoozes = state.snoozes.filter((snooze) => snooze.alarmId === id);
    state.alarms.splice(index, 1);
    state.snoozes = state.snoozes.filter((snooze) => snooze.alarmId !== id);
    persist();
    renderAlarms();
    updateSummary();
    updateNextAlarm();
    syncWakeLock();

    if (allowUndo) {
      showToast(`${alarmName(removed)} deleted`, {
        actionLabel: "Undo",
        duration: 6000,
        onAction: () => {
          state.alarms.splice(Math.min(index, state.alarms.length), 0, removed);
          state.snoozes.push(...removedSnoozes);
          persist();
          renderAlarms({ animate: true });
          updateSummary();
          updateNextAlarm();
          syncWakeLock();
          showToast("Alarm restored.");
        },
      });
    }
  }

  function toggleAlarm(id, enabled) {
    const alarm = state.alarms.find((item) => item.id === id);
    if (!alarm) return;
    alarm.enabled = enabled;
    if (!enabled) {
      state.snoozes = state.snoozes.filter((snooze) => snooze.alarmId !== id);
    } else {
      suppressCurrentMinute(alarm);
    }
    persist();

    const card = $(`.alarm-card[data-id="${CSS.escape(id)}"]`, els.alarmList);
    card?.classList.toggle("is-off", !enabled);
    const input = card?.querySelector('[data-action="toggle"]');
    if (input) input.setAttribute("aria-label", `Turn ${enabled ? "off" : "on"} ${timeLabel(alarm.time).label} alarm`);
    updateSummary();
    updateNextAlarm();
    syncWakeLock();
  }

  /* ------------------------------------------------------------------
     Ringing
  ------------------------------------------------------------------ */

  function startVibration(alarm) {
    if (!alarm.vibrate || typeof navigator.vibrate !== "function") return;
    const pattern = [650, 220, 650, 220, 650, 850];
    try {
      navigator.vibrate(pattern);
      vibrationTimer = window.setInterval(() => {
        try {
          navigator.vibrate(pattern);
        } catch {
          /* no-op */
        }
      }, 3200);
    } catch {
      /* vibration is optional */
    }
  }

  function stopVibration() {
    if (vibrationTimer) {
      window.clearInterval(vibrationTimer);
      vibrationTimer = null;
    }
    if (typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate(0);
      } catch {
        /* no-op */
      }
    }
  }

  function setAppBadge() {
    if ("setAppBadge" in navigator) {
      navigator.setAppBadge(1).catch(() => {});
    }
  }

  function clearAppBadge() {
    if ("clearAppBadge" in navigator) {
      navigator.clearAppBadge().catch(() => {});
    }
  }

  function notificationIcon() {
    return new URL("assets/icons/icon-192.png", window.location.href).href;
  }

  async function showAlarmNotification(alarm, isSnooze) {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const title = isSnooze ? `Snoozed alarm · ${alarmName(alarm)}` : `Alarm · ${alarmName(alarm)}`;
    const body = `It’s ${timeLabel(alarm.time).label}. Tap to open Daybreak.`;
    const tag = `daybreak-alarm-${alarm.id}`;
    activeNotificationTag = tag;
    const options = {
      body,
      tag,
      renotify: true,
      requireInteraction: true,
      icon: notificationIcon(),
      badge: notificationIcon(),
      vibrate: alarm.vibrate ? [500, 250, 500, 250, 500] : undefined,
      data: { url: window.location.href },
      actions: [
        { action: "snooze", title: "Snooze" },
        { action: "dismiss", title: "Dismiss" },
      ],
    };

    try {
      if ("serviceWorker" in navigator) {
        const registration = await navigator.serviceWorker.ready;
        await registration.showNotification(title, options);
        return;
      }
    } catch {
      /* fall through to a page notification */
    }

    try {
      new Notification(title, options);
    } catch {
      /* notifications are optional */
    }
  }

  function closeAlarmNotification(tag = activeNotificationTag) {
    if (!tag) return;
    activeNotificationTag = null;
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.ready
      .then((registration) => registration.getNotifications({ tag }))
      .then((notifications) => notifications.forEach((notification) => notification.close()))
      .catch(() => {});
  }

  function showRingScreen(alarm, { isSnooze = false, isTest = false } = {}) {
    const time = timeLabel(alarm.time);
    els.ringLabel.textContent = alarmName(alarm);
    els.ringTime.innerHTML = `${time.main}${time.period ? ` <span>${time.period}</span>` : ""}`;
    els.ringRepeat.textContent = isTest
      ? "A preview of your ringing screen"
      : isSnooze
        ? `Snoozed alarm · ${repeatSummary(alarm.days)}`
        : `${repeatSummary(alarm.days)} · ${SOUND_NAMES[alarm.sound]}`;
    els.snoozeLabel.textContent = `${alarm.snooze || 5} minutes`;
    els.snoozeBtn.hidden = isTest;
    els.ringActions.classList.toggle("is-single", isTest);
    els.ringClock.textContent = new Date().toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
    });
    els.ringScreen.hidden = false;
    const appShell = $(".app");
    if (appShell) appShell.inert = true;
    document.body.classList.add("is-ringing");
    syncBodyLock();
    requestAnimationFrame(() => els.ringScreen.classList.add("is-open"));
    window.setTimeout(() => els.stopBtn.focus({ preventScroll: true }), 420);
  }

  function fireAlarm(alarm, { isSnooze = false, isTest = false } = {}) {
    if (activeRinging && !isTest) return;
    if (isTest && activeRinging) stopRinging();
    hideToast();
    hideAllOverlays();
    activeRinging = { alarm, isSnooze, isTest };
    document.title = `Alarm — ${alarmName(alarm)} · Daybreak`;
    showRingScreen(alarm, { isSnooze, isTest });
    AudioEngine.start(alarm.sound);
    if (!isTest) {
      state.activeAlert = {
        alarmId: alarm.id,
        isSnooze,
        startedAt: Date.now(),
      };
      persist();
      startVibration(alarm);
      setAppBadge();
      showAlarmNotification(alarm, isSnooze);
    }
  }

  function stopRinging({ snoozed = false } = {}) {
    if (!activeRinging) return;
    const session = activeRinging;
    activeRinging = null;
    AudioEngine.stop();
    stopVibration();
    closeAlarmNotification();
    clearAppBadge();
    els.ringScreen.classList.remove("is-open");
    const appShell = $(".app");
    if (appShell) appShell.inert = false;
    document.body.classList.remove("is-ringing");
    document.title = "Daybreak — Alarm clock";
    window.setTimeout(() => {
      if (!activeRinging) els.ringScreen.hidden = true;
    }, 520);

    if (!session.isTest) {
      const alarm = state.alarms.find((item) => item.id === session.alarm.id);
      if (alarm && !snoozed && alarm.days.length === 0) {
        alarm.enabled = false;
      }
      state.activeAlert = null;
      persist();
      renderAlarms();
      updateSummary();
      updateNextAlarm();
    }

    syncBodyLock();
    syncWakeLock();
  }

  function snoozeActiveAlarm() {
    if (!activeRinging) return;
    const session = activeRinging;
    if (session.isTest) {
      stopRinging();
      showToast("That’s the full alarm experience.");
      return;
    }
    const alarm = state.alarms.find((item) => item.id === session.alarm.id);
    if (!alarm) {
      stopRinging();
      return;
    }
    const minutes = alarm.snooze || 5;
    state.snoozes.push({
      id: uid(),
      alarmId: alarm.id,
      at: Date.now() + minutes * 60000,
    });
    persist();
    stopRinging({ snoozed: true });
    showToast(`Snoozed for ${minutes} minutes.`);
    closeAlarmNotification();
  }

  function openTestAlarm() {
    const now = new Date();
    const alarm = {
      id: "test-alarm",
      time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
      label: "Test alarm",
      days: [],
      enabled: true,
      sound: "sunrise",
      vibrate: true,
      snooze: 5,
      lastFired: null,
    };
    closeOverlay(els.settingsOverlay);
    window.setTimeout(() => fireAlarm(alarm, { isTest: true }), 120);
  }

  /* ------------------------------------------------------------------
     Alarms + snooze scheduling
  ------------------------------------------------------------------ */

  function checkAlarms(now = new Date()) {
    if (activeRinging) return false;
    for (const alarm of state.alarms) {
      if (!alarm.enabled) continue;
      const occurrence = occurrenceOn(now, alarm.time);
      const difference = now.getTime() - occurrence.getTime();
      if (difference < 0 || difference >= 45000) continue;
      if (alarm.days.length && !alarm.days.includes(now.getDay())) continue;
      const key = `${dateKey(occurrence)}T${alarm.time}`;
      if (alarm.lastFired === key) continue;
      alarm.lastFired = key;
      persist();
      fireAlarm(alarm, { isSnooze: false });
      return true;
    }
    return false;
  }

  function checkSnoozes(now = new Date()) {
    if (activeRinging || !state.snoozes.length) return false;
    let changed = false;
    for (let index = state.snoozes.length - 1; index >= 0; index -= 1) {
      const snooze = state.snoozes[index];
      const alarm = state.alarms.find((item) => item.id === snooze.alarmId);
      const elapsed = now.getTime() - snooze.at;

      if (!alarm || !alarm.enabled) {
        state.snoozes.splice(index, 1);
        changed = true;
        continue;
      }
      if (elapsed >= 0 && elapsed < 5 * 60000) {
        state.snoozes.splice(index, 1);
        persist();
        fireAlarm(alarm, { isSnooze: true });
        return true;
      }
      if (elapsed >= 5 * 60000) {
        state.snoozes.splice(index, 1);
        changed = true;
      }
    }
    if (changed) persist();
    return false;
  }

  function tick() {
    const now = new Date();
    updateClock(now);
    if (!activeRinging) {
      checkSnoozes(now);
      if (!activeRinging) checkAlarms(now);
    }
    updateNextAlarm(now);
    syncWakeLock();
  }

  /* ------------------------------------------------------------------
     Wake lock
  ------------------------------------------------------------------ */

  function wantsWakeLock() {
    if (!state.settings.wakeLock || document.visibilityState !== "visible") return false;
    if (activeRinging) return true;
    const next = getNextCandidate(new Date());
    return Boolean(next && next.at.getTime() - Date.now() <= 10 * 60000);
  }

  async function acquireWakeLock() {
    if (wakeLock || wakeLockRequest || !("wakeLock" in navigator)) return;
    try {
      wakeLockRequest = navigator.wakeLock.request("screen");
      wakeLock = await wakeLockRequest;
      wakeLock.addEventListener("release", () => {
        wakeLock = null;
        wakeLockWanted = false;
      });
    } catch {
      wakeLock = null;
    } finally {
      wakeLockRequest = null;
    }
  }

  function releaseWakeLock() {
    if (!wakeLock) return;
    const lock = wakeLock;
    wakeLock = null;
    lock.release().catch(() => {});
  }

  function syncWakeLock() {
    const wanted = wantsWakeLock();
    if (wanted === wakeLockWanted) return;
    wakeLockWanted = wanted;
    if (wanted) acquireWakeLock();
    else releaseWakeLock();
  }

  /* ------------------------------------------------------------------
     Notifications
  ------------------------------------------------------------------ */

  function notificationSupport() {
    return "Notification" in window;
  }

  function updateNotificationUI() {
    if (!els.notificationStatus) return;
    if (!notificationSupport()) {
      els.notificationStatus.textContent = "Not supported in this browser";
      els.notificationBtn.textContent = "Unavailable";
      els.notificationBtn.disabled = true;
      return;
    }
    const permission = Notification.permission;
    if (permission === lastNotificationState) return;
    lastNotificationState = permission;
    els.notificationBtn.disabled = permission === "denied";
    if (permission === "granted") {
      els.notificationStatus.textContent = "On · you’ll get a nudge when an alarm rings";
      els.notificationBtn.textContent = "On";
      els.notificationBtn.title = "Send a test notification";
    } else if (permission === "denied") {
      els.notificationStatus.textContent = "Blocked in your browser’s site settings";
      els.notificationBtn.textContent = "Blocked";
      els.notificationBtn.title = "Notifications are blocked";
    } else {
      els.notificationStatus.textContent = "Get a nudge when an alarm rings";
      els.notificationBtn.textContent = "Enable";
      els.notificationBtn.title = "Enable notifications";
    }
  }

  async function showTestNotification() {
    if (!notificationSupport() || Notification.permission !== "granted") return;
    const title = "Daybreak is ready";
    const options = {
      body: "This is how a notification will look when your alarm rings.",
      tag: "daybreak-test",
      icon: notificationIcon(),
      badge: notificationIcon(),
      data: { url: window.location.href },
    };
    try {
      if ("serviceWorker" in navigator) {
        const registration = await navigator.serviceWorker.ready;
        await registration.showNotification(title, options);
        return;
      }
    } catch {
      /* fall back */
    }
    try {
      new Notification(title, options);
    } catch {
      /* no-op */
    }
  }

  async function requestNotifications() {
    if (!notificationSupport()) {
      showToast("This browser doesn’t support notifications.");
      return;
    }
    if (Notification.permission === "granted") {
      showTestNotification();
      showToast("Notifications are already on.");
      updateNotificationUI();
      return;
    }
    if (Notification.permission === "denied") {
      showToast("Notifications are blocked. Enable them in your browser’s site settings.");
      updateNotificationUI();
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      updateNotificationUI();
      if (permission === "granted") {
        showToast("Notifications enabled.");
        showTestNotification();
      } else if (permission === "denied") {
        showToast("Notifications were turned off.");
      } else {
        showToast("No pressure — you can enable them anytime.");
      }
    } catch {
      showToast("Couldn’t request notifications in this browser.");
    }
  }

  /* ------------------------------------------------------------------
     Settings
  ------------------------------------------------------------------ */

  function updateSettingsUI() {
    els.hour24Toggle.checked = state.settings.hour24;
    els.volumeRange.value = String(state.settings.volume);
    els.volumeValue.textContent = `${state.settings.volume}%`;
    els.wakeLockToggle.checked = state.settings.wakeLock;
    lastNotificationState = "";
    updateNotificationUI();
    if (clearArmed) {
      clearArmed = false;
      if (clearTimer) window.clearTimeout(clearTimer);
      els.clearAllBtn.textContent = "Clear all alarms";
      els.clearAllBtn.classList.remove("is-armed");
    }
  }

  function openSettings() {
    updateSettingsUI();
    openOverlay(els.settingsOverlay);
  }

  function clearAllAlarms() {
    if (!clearArmed) {
      clearArmed = true;
      els.clearAllBtn.textContent = "Tap again to clear everything";
      els.clearAllBtn.classList.add("is-armed");
      clearTimer = window.setTimeout(() => {
        clearArmed = false;
        els.clearAllBtn.textContent = "Clear all alarms";
        els.clearAllBtn.classList.remove("is-armed");
      }, 4000);
      return;
    }
    clearArmed = false;
    if (clearTimer) window.clearTimeout(clearTimer);
    state.alarms = [];
    state.snoozes = [];
    persist();
    closeOverlay(els.settingsOverlay);
    renderAlarms();
    updateSummary();
    updateNextAlarm();
    syncWakeLock();
    showToast("All alarms cleared.");
  }

  /* ------------------------------------------------------------------
     Install
  ------------------------------------------------------------------ */

  function isStandalone() {
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches ||
      window.navigator.standalone === true
    );
  }

  function updateInstallVisibility() {
    els.installBtn.hidden = isStandalone();
  }

  function installPlatform() {
    const ua = navigator.userAgent;
    if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) {
      return "ios";
    }
    if (/Android/i.test(ua)) return "android";
    return "desktop";
  }

  function openInstallSheet() {
    if (isStandalone()) {
      showToast("Daybreak is already installed.");
      return;
    }
    const platform = installPlatform();
    let steps = [];
    let note = "Installing keeps Daybreak one tap away and lets it open without browser clutter.";
    let autoInstall = Boolean(deferredInstallPrompt);

    if (platform === "ios") {
      steps = [
        "Open this page in <strong>Safari</strong>.",
        "Tap the <strong>Share</strong> button in the toolbar.",
        "Scroll down and choose <strong>Add to Home Screen</strong>.",
        "Tap <strong>Add</strong> — Daybreak will appear like an app.",
      ];
      note = "On iPhone, only Safari can install home-screen apps. Other browsers can’t add Daybreak to your Home Screen.";
    } else if (platform === "android") {
      if (autoInstall) {
        steps = [
          "Tap <strong>Install now</strong> below.",
          "Confirm with <strong>Install</strong> when Chrome asks.",
          "Open Daybreak from your Home Screen or app drawer.",
        ];
      } else {
        steps = [
          "Open the <strong>browser menu</strong> (⋮) in Chrome.",
          "Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.",
          "Confirm and open Daybreak from your Home Screen.",
        ];
      }
    } else {
      if (autoInstall) {
        steps = [
          "Tap <strong>Install now</strong> below.",
          "Confirm with <strong>Install</strong> when your browser asks.",
          "Daybreak will open in its own window from now on.",
        ];
      } else {
        steps = [
          "Click the <strong>install icon</strong> in your browser’s address bar.",
          "Or open the browser menu and choose <strong>Install Daybreak</strong>.",
          "Confirm — Daybreak will open in its own window.",
        ];
      }
    }

    els.installSteps.innerHTML = steps
      .map(
        (step, index) =>
          `<div class="install-step"><span class="step-num">${index + 1}</span><span>${step}</span></div>`
      )
      .join("");
    els.installNote.textContent = note;
    els.installNowBtn.hidden = !autoInstall;
    openOverlay(els.installOverlay);
  }

  async function promptInstall() {
    if (!deferredInstallPrompt) return;
    const prompt = deferredInstallPrompt;
    deferredInstallPrompt = null;
    els.installNowBtn.hidden = true;
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === "accepted") {
        closeOverlay(els.installOverlay);
        showToast("Daybreak is installing. You’ll find it with your apps.");
      } else {
        showToast("No rush — you can install it anytime.");
      }
    } catch {
      showToast("Your browser couldn’t start the install. Try the browser menu.");
    }
  }

  /* ------------------------------------------------------------------
     Events
  ------------------------------------------------------------------ */

  function bindEvents() {
    document.addEventListener("pointerdown", () => AudioEngine.unlock(), { once: true, capture: true });

    els.addAlarmBtn.addEventListener("click", () => openAlarmEditor());
    els.emptyAddBtn.addEventListener("click", () => openAlarmEditor());
    els.nextAlarmJump.addEventListener("click", () => {
      if (!state.alarms.length) {
        openAlarmEditor();
      } else {
        els.alarmList.scrollIntoView({ behavior: "smooth", block: "center" });
        const firstCard = $(".alarm-main", els.alarmList);
        window.setTimeout(() => firstCard?.focus({ preventScroll: true }), 500);
      }
    });

    els.alarmList.addEventListener("click", (event) => {
      if (event.target.closest(".switch")) return;
      const card = event.target.closest(".alarm-card");
      if (!card) return;
      const alarm = state.alarms.find((item) => item.id === card.dataset.id);
      if (alarm) openAlarmEditor(alarm);
    });

    els.alarmList.addEventListener("change", (event) => {
      const input = event.target.closest('[data-action="toggle"]');
      if (!input) return;
      const card = input.closest(".alarm-card");
      if (card) toggleAlarm(card.dataset.id, input.checked);
    });

    els.closeAlarmBtn.addEventListener("click", () => {
      stopPreview();
      closeOverlay(els.alarmOverlay);
    });
    els.alarmForm.addEventListener("submit", saveAlarm);
    els.alarmLabel.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        els.alarmForm.requestSubmit();
      }
    });

    els.quickRepeats.addEventListener("click", (event) => {
      const chip = event.target.closest("[data-repeat]");
      if (!chip || !draft) return;
      draft.days = [...(REPEAT_PRESETS[chip.dataset.repeat] || [])].sort((a, b) => a - b);
      renderRepeatChoices();
    });

    els.dayPicker.addEventListener("click", (event) => {
      const button = event.target.closest("[data-day]");
      if (!button || !draft) return;
      const day = Number(button.dataset.day);
      if (draft.days.includes(day)) draft.days = draft.days.filter((item) => item !== day);
      else draft.days = [...draft.days, day].sort((a, b) => a - b);
      renderRepeatChoices();
    });

    els.soundGrid.addEventListener("change", (event) => {
      if (event.target.name === "sound") previewSound(event.target.value);
    });
    els.soundGrid.addEventListener("click", (event) => {
      const card = event.target.closest(".sound-card");
      if (!card) return;
      window.setTimeout(() => {
        const input = card.querySelector('input[name="sound"]');
        if (input?.checked) previewSound(card.dataset.sound);
      }, 0);
    });

    els.deleteAlarmBtn.addEventListener("click", () => {
      if (!editingId) return;
      const id = editingId;
      stopPreview();
      closeOverlay(els.alarmOverlay);
      window.setTimeout(() => deleteAlarmById(id), 80);
    });

    els.settingsBtn.addEventListener("click", openSettings);
    els.closeSettingsBtn.addEventListener("click", () => closeOverlay(els.settingsOverlay));

    els.hour24Toggle.addEventListener("change", () => {
      state.settings.hour24 = els.hour24Toggle.checked;
      persist();
      lastClockText = "";
      lastNextText = "";
      updateClock();
      renderAlarms();
      updateNextAlarm();
    });

    els.volumeRange.addEventListener("input", () => {
      state.settings.volume = clamp(Number(els.volumeRange.value) || 0, 0, 100);
      els.volumeValue.textContent = `${state.settings.volume}%`;
      AudioEngine.setVolume();
    });
    els.volumeRange.addEventListener("change", () => {
      persist();
      if (document.visibilityState === "visible") {
        previewSound("chime");
      }
    });

    els.notificationBtn.addEventListener("click", requestNotifications);
    els.wakeLockToggle.addEventListener("change", () => {
      state.settings.wakeLock = els.wakeLockToggle.checked;
      persist();
      syncWakeLock();
      if (!state.settings.wakeLock) releaseWakeLock();
    });
    els.testAlarmBtn.addEventListener("click", openTestAlarm);
    els.clearAllBtn.addEventListener("click", clearAllAlarms);

    els.howItWorksBtn.addEventListener("click", () => openOverlay(els.infoOverlay));
    els.closeInfoBtn.addEventListener("click", () => closeOverlay(els.infoOverlay));
    els.infoDoneBtn.addEventListener("click", () => closeOverlay(els.infoOverlay));

    els.installBtn.addEventListener("click", openInstallSheet);
    els.closeInstallBtn.addEventListener("click", () => closeOverlay(els.installOverlay));
    els.installNowBtn.addEventListener("click", promptInstall);

    els.snoozeBtn.addEventListener("click", snoozeActiveAlarm);
    els.stopBtn.addEventListener("click", () => stopRinging());

    els.toastAction.addEventListener("click", () => {
      const action = toastActionHandler;
      hideToast();
      if (action) action();
    });

    for (const overlay of $$(".sheet-overlay")) {
      overlay.addEventListener("click", (event) => {
        if (event.target === overlay) {
          if (overlay === els.alarmOverlay) stopPreview();
          closeOverlay(overlay);
        }
      });
    }

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && currentOverlay) {
        event.preventDefault();
        if (currentOverlay === els.alarmOverlay) stopPreview();
        closeOverlay(currentOverlay);
        return;
      }
      if (event.key === "Tab") trapFocus(event);
    });

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) {
        const now = new Date();
        lastClockText = "";
        lastNextText = "";
        updateClock(now);
        updateNextAlarm(now);
        checkSnoozes(now);
        if (!activeRinging) checkAlarms(now);
        updateNotificationUI();
      }
      syncWakeLock();
    });

    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      deferredInstallPrompt = event;
    });

    window.addEventListener("appinstalled", () => {
      deferredInstallPrompt = null;
      updateInstallVisibility();
      closeOverlay(els.installOverlay);
      showToast("Daybreak is installed. You’re all set.");
    });

    window.matchMedia("(display-mode: standalone)").addEventListener?.("change", updateInstallVisibility);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", (event) => {
        const action = event.data?.type;
        if (!activeRinging) return;
        if (action === "snooze") snoozeActiveAlarm();
        if (action === "dismiss") stopRinging();
      });
    }
  }

  /* ------------------------------------------------------------------
     Boot
  ------------------------------------------------------------------ */

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  function cleanNotificationActionParam() {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("notificationAction")) return;
    url.searchParams.delete("notificationAction");
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
  }

  function restoreActiveAlert() {
    const alert = state.activeAlert;
    if (!alert) {
      cleanNotificationActionParam();
      return false;
    }

    const age = Date.now() - alert.startedAt;
    const alarm = state.alarms.find((item) => item.id === alert.alarmId);
    const action = new URLSearchParams(window.location.search).get("notificationAction");
    cleanNotificationActionParam();

    if (!alarm || age < 0 || age > 10 * 60000) {
      state.activeAlert = null;
      if (alarm && alarm.days.length === 0) alarm.enabled = false;
      persist();
      renderAlarms();
      updateSummary();
      updateNextAlarm();
      return false;
    }

    if (action === "dismiss") {
      state.activeAlert = null;
      if (alarm.days.length === 0) alarm.enabled = false;
      persist();
      renderAlarms();
      updateSummary();
      updateNextAlarm();
      showToast("Alarm dismissed.");
      return true;
    }

    if (action === "snooze") {
      const minutes = alarm.snooze || 5;
      state.activeAlert = null;
      state.snoozes.push({
        id: uid(),
        alarmId: alarm.id,
        at: Date.now() + minutes * 60000,
      });
      persist();
      renderAlarms();
      updateSummary();
      updateNextAlarm();
      showToast(`Snoozed for ${minutes} minutes.`);
      return true;
    }

    fireAlarm(alarm, { isSnooze: alert.isSnooze });
    return true;
  }

  function handleStartupQuery() {
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1") {
      window.history.replaceState({}, "", window.location.pathname + window.location.hash);
      window.setTimeout(() => {
        if (!activeRinging) openAlarmEditor();
      }, 280);
    }
  }

  function init() {
    bindEvents();
    updateInstallVisibility();
    updateClock(new Date());
    renderAlarms();
    updateSummary();
    updateNextAlarm(new Date());
    updateSettingsUI();
    updateNotificationUI();
    syncWakeLock();
    registerServiceWorker();
    const restored = restoreActiveAlert();
    if (!restored) handleStartupQuery();

    window.setInterval(tick, 500);
    window.setTimeout(tick, 80);
  }

  init();
})();
