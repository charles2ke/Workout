// Shared helpers used by both pages.
//
// This file is loaded as a plain <script> before the page scripts, so it
// publishes its API on `window.WorkoutCommon` (and on `module.exports` so Jest
// can require it directly). There is no bundler: keep it dependency-free.

// Wrapped in an IIFE: these files are loaded as plain <script> tags, which share
// one global scope, so top-level declarations would otherwise collide.
(function () {

const storage = {
  get(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value === null ? fallback : JSON.parse(value);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(key);
      return true;
    } catch {
      return false;
    }
  }
};

// Display preferences are edited on the settings page and read back by the
// workout page, so the key, defaults and normalization live here.
const PREFS_KEY = "prefs";
const PREFS_DEFAULTS = { showNotes: true, showDifficulty: true, animate: true };

function loadPrefs() {
  const saved = storage.get(PREFS_KEY, PREFS_DEFAULTS);
  const source = saved && typeof saved === "object" ? saved : PREFS_DEFAULTS;
  return {
    showNotes: source.showNotes !== false,
    showDifficulty: source.showDifficulty !== false,
    animate: source.animate !== false
  };
}

function savePrefs(prefs) {
  const source = prefs && typeof prefs === "object" ? prefs : PREFS_DEFAULTS;
  return storage.set(PREFS_KEY, {
    showNotes: source.showNotes !== false,
    showDifficulty: source.showDifficulty !== false,
    animate: source.animate !== false
  });
}

// Formats a Date as YYYY-MM-DD using the local calendar day, so date keys never
// shift by a day the way `toISOString()` does for non-UTC timezones.
function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// Returns the date key `offsetDays` away from `dateKey` (negative goes back).
function shiftDateKey(dateKey, offsetDays) {
  const parts = String(dateKey).split("-").map(Number);
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  if (Number.isNaN(date.getTime())) return null;
  date.setDate(date.getDate() + offsetDays);
  return getLocalDateKey(date);
}

function formatSeconds(totalSeconds) {
  const safeSeconds = Math.max(0, Number(totalSeconds) || 0);
  const minutes = String(Math.floor(safeSeconds / 60)).padStart(2, "0");
  const seconds = String(safeSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function round(value, decimals = 0) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function toNumber(value) {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(String(value).replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function formatNumber(value, decimals = 0) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return value.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

// Weights are always stored in kilograms; the unit is purely a display and
// input preference, so switching it never rewrites the history.
const UNIT_KEY = "units";
const KG_PER_LB = 0.45359237;

function loadUnit() {
  return storage.get(UNIT_KEY, "kg") === "lb" ? "lb" : "kg";
}

function saveUnit(unit) {
  return storage.set(UNIT_KEY, unit === "lb" ? "lb" : "kg");
}

function toDisplayWeight(kilograms, unit) {
  return unit === "lb" ? round(kilograms / KG_PER_LB, 1) : round(kilograms, 2);
}

// Three decimals (one gram) is enough for a pound value to survive the trip to
// kilograms and back unchanged.
function toKilograms(value, unit) {
  return unit === "lb" ? round(value * KG_PER_LB, 3) : value;
}

// Hands a generated file to the user and resolves to a sentence describing what
// happened. Web views in the native shells ignore download links, so those use
// the share sheet, or the clipboard where sharing files is not supported.
async function saveTextFile(name, type, text) {
  if (!window.Capacitor?.isNativePlatform?.()) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const link = createElement("a", { attrs: { href: url, download: name } });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return `Download started: ${name}`;
  }

  const files = [new File([text], name, { type })];
  if (navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files });
      return `Shared ${name}`;
    } catch {
      return "Sharing was cancelled — nothing was saved.";
    }
  }

  try {
    await navigator.clipboard.writeText(text);
    return `This app cannot save files here, so the contents of ${name} were copied to the clipboard. Paste them somewhere safe.`;
  } catch {
    return `Could not save ${name} on this device.`;
  }
}

const navigation = {
  /* istanbul ignore next -- real navigation is not exercised under jsdom */
  reload() {
    window.location.reload();
  }
};

// The back/forward cache brings a page back exactly as it was left, including
// data another page has since changed. Reloads in that case, so the page never
// shows, or saves over newer data with, an old copy.
function reloadIfOutdated(keys) {
  const signature = () => JSON.stringify(keys.map((key) => storage.get(key, null)));
  let hidden = null;
  window.addEventListener("pagehide", () => {
    hidden = signature();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted && hidden !== signature()) navigation.reload();
  });
}

// Small DOM builder so the render code stays readable without innerHTML.
function createElement(tag, options = {}) {
  const element = document.createElement(tag);
  if (options.className) element.className = options.className;
  if (options.text !== undefined) element.textContent = options.text;
  for (const [name, value] of Object.entries(options.attrs || {})) {
    element.setAttribute(name, value);
  }
  for (const child of options.children || []) element.append(child);
  return element;
}

const WorkoutCommon = {
  storage,
  PREFS_KEY,
  PREFS_DEFAULTS,
  loadPrefs,
  savePrefs,
  getLocalDateKey,
  shiftDateKey,
  formatSeconds,
  round,
  toNumber,
  formatNumber,
  UNIT_KEY,
  loadUnit,
  saveUnit,
  toDisplayWeight,
  toKilograms,
  saveTextFile,
  navigation,
  reloadIfOutdated,
  createElement
};

/* istanbul ignore next */
if (typeof window !== "undefined") {
  window.WorkoutCommon = WorkoutCommon;
}

/* istanbul ignore next */
if (typeof module !== "undefined") {
  module.exports = WorkoutCommon;
}
})();
