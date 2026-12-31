// Workout Program page: day tabs, exercise cards, logging, timers and profile.
// The plan itself lives in program.js.

// Wrapped in an IIFE: these files are loaded as plain <script> tags, which share
// one global scope, so top-level declarations would otherwise collide.
(function () {

// ===== Utilities =====
/* istanbul ignore next -- browser global in the page, require() under Jest */
const Common = (typeof window !== "undefined" && window.WorkoutCommon) || require("./common.js");

/* istanbul ignore next -- browser global in the page, require() under Jest */
const Log = (typeof window !== "undefined" && window.WorkoutLog) || require("./workout-log.js");

/* istanbul ignore next -- browser global in the page, require() under Jest */
const Program = (typeof window !== "undefined" && window.WorkoutProgram) || require("./program.js");

/* istanbul ignore next -- browser global in the page, require() under Jest */
const Training = (typeof window !== "undefined" && window.TrainingCore) || require("./training-core.js");

/* istanbul ignore next -- browser global in the page, require() under Jest */
const { createLogControls, bindLogControls } = (typeof window !== "undefined" && window.LogUi) || require("./log-ui.js");

/* istanbul ignore next -- browser global in the page, require() under Jest */
const { mountProgramEditor } = (typeof window !== "undefined" && window.ProgramEditor) || require("./program-editor.js");

const { storage, getLocalDateKey, formatSeconds, createElement, toNumber, loadPrefs, loadUnit, toDisplayWeight, toKilograms } = Common;
const { WORKOUT_DATA, loadProgram, saveProgram, resolveDays, groupText } = Program;
const { suggestNext, DEFAULT_BAR, platesPerSide, warmupRamp } = Training;
const {
  WORKOUT_LOG_KEY,
  exerciseKey,
  exerciseIdentity,
  loadLog,
  getEntry,
  updateEntry,
  clearSession,
  sessionProgress,
  formatPerformance,
  lastPerformance,
  computeStreak,
  recentSessions
} = Log;

const DAY_IDS_BY_INDEX = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

function getTodayDayId(date = new Date()) {
  return DAY_IDS_BY_INDEX[date.getDay()] || WORKOUT_DATA[0].id;
}

function getInitialDayId() {
  const todayId = getTodayDayId();
  const todayKey = getLocalDateKey();
  const savedDay = storage.get("selectedDay", null);

  if (
    savedDay &&
    typeof savedDay === "object" &&
    savedDay.dateKey === todayKey &&
    WORKOUT_DATA.some((day) => day.id === savedDay.dayId)
  ) {
    return savedDay.dayId;
  }

  return todayId;
}

function createSvg(illustration, titleText) {
  const svgNs = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNs, "svg");
  svg.setAttribute("viewBox", "0 0 100 60");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", titleText);

  const title = document.createElementNS(svgNs, "title");
  title.textContent = titleText;
  svg.appendChild(title);

  const add = (name, attrs) => {
    const el = document.createElementNS(svgNs, name);
    Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, String(value)));
    svg.appendChild(el);
  };

  switch (illustration) {
    case "press":
      add("rect", { x: 15, y: 42, width: 70, height: 4, fill: "#475569" });
      add("circle", { cx: 25, cy: 35, r: 5, fill: "#38bdf8" });
      add("line", { x1: 28, y1: 37, x2: 65, y2: 37, stroke: "#38bdf8", "stroke-width": 4, class: "anim-press" });
      add("line", { x1: 45, y1: 15, x2: 45, y2: 35, stroke: "#cbd5e1", "stroke-width": 3, class: "anim-press" });
      break;
    case "pull":
      add("line", { x1: 20, y1: 10, x2: 80, y2: 10, stroke: "#cbd5e1", "stroke-width": 3 });
      add("circle", { cx: 50, cy: 28, r: 5, fill: "#38bdf8", class: "anim-pull" });
      add("line", { x1: 50, y1: 33, x2: 50, y2: 52, stroke: "#38bdf8", "stroke-width": 4, class: "anim-pull" });
      add("path", { d: "M 50 35 L 30 20 M 50 35 L 70 20", stroke: "#38bdf8", "stroke-width": 3, fill: "none", class: "anim-pull" });
      break;
    case "squat":
      add("circle", { cx: 40, cy: 20, r: 5, fill: "#38bdf8", class: "anim-squat" });
      add("path", { d: "M 40 25 L 40 38 L 25 45 L 25 58", stroke: "#38bdf8", "stroke-width": 4, fill: "none", class: "anim-squat" });
      add("circle", { cx: 48, cy: 28, r: 4, fill: "#cbd5e1", class: "anim-squat" });
      break;
    case "cardio":
      add("path", { d: "M 10 30 Q 30 10 50 30 T 90 30", fill: "none", stroke: "#38bdf8", "stroke-width": 3 });
      add("circle", { cx: 50, cy: 30, r: 4, fill: "#f8fafc", class: "anim-run" });
      break;
    case "row":
      add("rect", { x: 20, y: 38, width: 45, height: 4, fill: "#475569" });
      add("circle", { cx: 30, cy: 20, r: 5, fill: "#38bdf8" });
      add("path", { d: "M 45 28 L 45 42", stroke: "#38bdf8", "stroke-width": 3, class: "anim-row" });
      break;
    case "split":
      add("rect", { x: 70, y: 38, width: 20, height: 4, fill: "#475569" });
      add("circle", { cx: 42, cy: 18, r: 5, fill: "#38bdf8", class: "anim-squat" });
      add("path", { d: "M 42 23 L 42 40 L 35 58", stroke: "#38bdf8", "stroke-width": 4, fill: "none", class: "anim-squat" });
      break;
    case "swing":
      add("circle", { cx: 50, cy: 18, r: 5, fill: "#38bdf8" });
      add("path", { d: "M 40 48 Q 55 48 70 28", stroke: "#f8fafc", "stroke-width": 2, "stroke-dasharray": "2,2", fill: "none" });
      add("circle", { cx: 70, cy: 28, r: 4, fill: "#38bdf8", class: "anim-swing" });
      break;
    case "recovery":
      add("rect", { x: 25, y: 38, width: 50, height: 12, rx: 6, fill: "#475569", class: "anim-roll" });
      add("circle", { cx: 50, cy: 28, r: 5, fill: "#38bdf8", class: "anim-pulse" });
      break;
    default:
      add("rect", { x: 10, y: 12, width: 80, height: 36, rx: 6, fill: "#334155" });
      add("text", { x: 50, y: 34, "text-anchor": "middle", fill: "#cbd5e1", "font-size": 8 });
      svg.lastChild.textContent = "Exercise";
  }

  return svg;
}

// ===== UI Rendering =====
const tabsNav = document.getElementById("day-tabs");
const workoutContent = document.getElementById("workout-content");
const nameInput = document.getElementById("name-input");
const ageInput = document.getElementById("age-input");
const ethnicityInput = document.getElementById("ethnicity-input");
const heightInput = document.getElementById("height-input");
const weightInput = document.getElementById("weight-input");
const copyAnnouncement = document.getElementById("copy-announcement");
const streakDisplay = document.getElementById("streak-display");
const historyList = document.getElementById("history-list");
const historyEmpty = document.getElementById("history-empty");
const clearTodayButton = document.getElementById("clear-today-log");
const videoDialog = document.getElementById("video-dialog");
const videoPlayer = document.getElementById("video-player");

function openExerciseVideo({ title, youtubeId }, watchUrl) {
  document.getElementById("video-title").textContent = title;
  document.getElementById("video-watch-link").href = watchUrl;
  if (navigator.onLine) {
    videoPlayer.replaceChildren(createElement("iframe", {
      attrs: {
        src: `https://www.youtube-nocookie.com/embed/${youtubeId}`,
        title: `${title} video`,
        referrerpolicy: "strict-origin-when-cross-origin",
        allow: "encrypted-media; picture-in-picture",
        allowfullscreen: ""
      }
    }));
  } else {
    videoPlayer.textContent = "You're offline. Reconnect and reopen this video to watch.";
  }
  videoDialog.showModal();
}

// Removing the player also stops playback when the dialog is dismissed with Escape.
videoDialog?.addEventListener("close", () => videoPlayer.replaceChildren());

function createVideoControls(exercise) {
  const controls = exercise.videos.map((video) => {
    const watchUrl = `https://www.youtube.com/watch?v=${video.youtubeId}`;
    const label = `${video.title} video`;
    // Older iOS web views can follow the watch link but cannot show a modal dialog.
    if (
      typeof videoDialog?.showModal !== "function" ||
      !["http:", "https:"].includes(window.location.protocol)
    ) {
      return createElement("a", {
        className: "button",
        text: `${label} (new tab)`,
        attrs: { href: watchUrl, target: "_blank", rel: "noopener noreferrer" }
      });
    }
    const button = createElement("button", {
      className: "button",
      text: label,
      attrs: { type: "button", "aria-haspopup": "dialog" }
    });
    button.addEventListener("click", () => {
      button.focus();
      openExerciseVideo(video, watchUrl);
    });
    return button;
  });
  return createElement("div", {
    className: "exercise-videos",
    attrs: { role: "group", "aria-label": `Video demos for ${exercise.name}` },
    children: [
      createElement("p", { text: "Video demos · YouTube · Internet required" }),
      ...controls
    ]
  });
}

// ===== Workout log =====
let workoutLog = loadLog();
let program = loadProgram();
let programDays = resolveDays(program);
let unit = loadUnit();

// Only the plan's own exercises predate stable ids. A custom exercise may share
// a name with one of them and must not adopt its history.
function legacyKeyFor(exercise) {
  return exercise.id && !exercise.custom ? exerciseKey(exercise.name) : null;
}

function exerciseIdentitiesFor(day) {
  return day.exercises.map((exercise) => ({
    key: exerciseIdentity(exercise),
    legacyKey: legacyKeyFor(exercise)
  }));
}

function lastPerformanceText(key, todayKey, legacyKey) {
  const previous = lastPerformance(workoutLog, key, todayKey, legacyKey);
  if (!previous) return "No previous entry yet — today sets the baseline.";
  return `Last time (${previous.dateKey}): ${formatPerformance(previous.entry, unit)}`;
}

// Builds the per-exercise log controls: what was actually performed, what to
// beat from the last time it was recorded, and what to aim for next.
function createCardLogControls(card) {
  const { exerciseKey: key, legacyExerciseKey: legacyKey, exerciseName, target, rounds } = card.dataset;
  const todayKey = getLocalDateKey();
  const suggestion = suggestNext(workoutLog, { key, legacyKey, beforeDateKey: todayKey, target, rounds: Number(rounds), unit });
  const lines = [{ className: "log-last", text: lastPerformanceText(key, todayKey, legacyKey) }];
  if (suggestion) lines.push({ className: "log-next", text: suggestion });
  return createLogControls({ name: exerciseName, entry: getEntry(workoutLog, todayKey, key, legacyKey), unit, lines });
}

// Per-exercise rest timer: the athlete taps "Round done" after finishing a
// round (set) and the countdown for that exercise's own rest interval starts,
// repeating until every round of the exercise is complete.
function createRestTimer(exercise) {
  // Every exercise in the program declares both values.
  const rounds = Number(exercise.rounds);
  const restSeconds = Number(exercise.restSeconds);

  const display = createElement("p", {
    className: "rest-display",
    text: formatSeconds(restSeconds),
    attrs: { role: "timer", "aria-label": `Rest remaining for ${exercise.name}` }
  });

  const startButton = createElement("button", {
    className: "button rest-start",
    text: "Round done \u2014 rest",
    attrs: { type: "button", "data-rest-start": "", "aria-label": `Finish a round of ${exercise.name} and start the rest timer` }
  });

  const skipButton = createElement("button", {
    className: "button secondary rest-skip",
    text: "Skip rest",
    attrs: { type: "button", "data-rest-skip": "", "aria-label": `Skip the rest timer for ${exercise.name}` }
  });
  skipButton.disabled = true;

  return createElement("div", {
    className: "exercise-rest",
    attrs: {
      "data-rest-seconds": String(restSeconds),
      "data-rest-rounds": String(rounds),
      "data-rest-round": "0"
    },
    children: [
      createElement("div", {
        className: "rest-head",
        children: [
          createElement("h4", { className: "rest-title", text: `Rest timer \u00b7 ${restSeconds}s` }),
          display
        ]
      }),
      createElement("div", { className: "rest-actions", children: [startButton, skipButton] }),
      createElement("p", {
        className: "rest-status",
        text: `Round 1 of ${rounds} \u2014 tap when the round is done.`,
        attrs: { role: "status" }
      })
    ]
  });
}

function renderTabs(days) {
  const fragment = document.createDocumentFragment();
  days.forEach((day, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tab-btn";
    button.role = "tab";
    button.id = `tab-${day.id}`;
    button.dataset.day = day.id;
    button.setAttribute("aria-controls", `panel-${day.id}`);
    button.setAttribute("aria-selected", "false");
    button.setAttribute("aria-label", `Show workout for ${day.title}`);
    button.tabIndex = index === 0 ? 0 : -1;
    button.textContent = day.label;
    fragment.appendChild(button);
  });
  tabsNav.replaceChildren(fragment);
}

function renderDays(days, { preserveCards = false } = {}) {
  // Full renders replace every card; editor renders reuse unchanged cards.
  if (!preserveCards) stopActiveRest();
  const existingCards = new Map(
    Array.from(workoutContent.querySelectorAll(".exercise-card"), (card) => [
      `${card.dataset.dayId}:${card.dataset.exerciseKey}`,
      card
    ])
  );
  const fragment = document.createDocumentFragment();

  days.forEach((day) => {
    const section = document.createElement("section");
    section.className = "day-section";
    section.id = `panel-${day.id}`;
    section.setAttribute("role", "tabpanel");
    section.setAttribute("aria-labelledby", `tab-${day.id}`);

    const header = document.createElement("div");
    header.className = "day-header";

    const title = document.createElement("h2");
    title.className = "day-title";
    title.textContent = day.title;

    const desc = document.createElement("p");
    desc.className = "day-desc";
    desc.textContent = day.description;

    const eta = document.createElement("p");
    eta.className = "day-time";
    eta.textContent = `Estimated completion time: ${day.estimatedMinutes} mins`;

    const progress = createElement("p", {
      className: "day-progress",
      attrs: { id: `progress-${day.id}`, "aria-live": "polite" }
    });

    header.append(title, desc, eta, progress);

    const grid = document.createElement("section");
    grid.className = "exercise-grid";
    grid.setAttribute("aria-label", `${day.label} exercises`);

    day.exercises.forEach((exercise) => {
      const cardKey = `${day.id}:${exerciseIdentity(exercise)}`;
      const previousCard = preserveCards ? existingCards.get(cardKey) : null;
      const signature = JSON.stringify({
        exercise: { ...exercise, group: exercise.group ?? "" },
        group: groupText(day, exercise)
      });
      if (previousCard?.dataset.renderSignature === signature) {
        grid.appendChild(previousCard);
        return;
      }

      const card = document.createElement("article");
      card.className = "exercise-card";

      const svgContainer = document.createElement("div");
      svgContainer.className = "svg-container";
      svgContainer.appendChild(createSvg(exercise.illustration, `${exercise.name} illustration`));

      const info = document.createElement("div");
      info.className = "exercise-info";

      const exerciseTitle = document.createElement("h3");
      exerciseTitle.className = "exercise-title";
      exerciseTitle.textContent = exercise.name;

      const stats = document.createElement("p");
      stats.className = "exercise-stats";
      stats.textContent = exercise.stats;

      const difficulty = document.createElement("p");
      difficulty.className = "exercise-difficulty";
      difficulty.textContent = `Difficulty: ${exercise.difficulty}`;

      const notes = document.createElement("p");
      notes.className = "exercise-notes";
      notes.textContent = exercise.notes;

      const copyButton = document.createElement("button");
      copyButton.type = "button";
      copyButton.className = "button copy-btn";
      copyButton.dataset.exercise = JSON.stringify({
        day: day.title,
        name: exercise.name,
        stats: exercise.stats,
        notes: exercise.notes,
        difficulty: exercise.difficulty
      });
      copyButton.setAttribute("aria-label", `Copy details for ${exercise.name}`);
      copyButton.textContent = "Copy details";

      const key = exerciseIdentity(exercise);
      card.dataset.exerciseKey = key;
      card.dataset.legacyExerciseKey = legacyKeyFor(exercise) || "";
      card.dataset.dayId = day.id;
      card.dataset.exerciseName = exercise.name;
      card.dataset.target = exercise.target;
      card.dataset.rounds = String(exercise.rounds);
      card.dataset.renderSignature = signature;

      const group = groupText(day, exercise);
      info.append(exerciseTitle, stats);
      if (group) info.append(createElement("p", { className: "exercise-group", text: group }));
      info.append(difficulty, notes);
      if (exercise.videos?.length) info.append(createVideoControls(exercise));
      info.append(
        copyButton,
        createCardLogControls(card),
        createRestTimer(exercise)
      );
      card.append(svgContainer, info);

      if (previousCard) {
        const oldRest = previousCard.querySelector(".exercise-rest");
        const newRest = card.querySelector(".exercise-rest");
        oldRest.dataset.restSeconds = String(exercise.restSeconds);
        oldRest.dataset.restRounds = String(exercise.rounds);
        oldRest.querySelector(".rest-title").textContent = `Rest timer · ${exercise.restSeconds}s`;
        if (activeRest?.panel !== oldRest) {
          const { round } = restPanelState(oldRest);
          const start = oldRest.querySelector(".rest-start");
          oldRest.classList.remove("resting");
          oldRest.querySelector(".rest-skip").disabled = true;
          if (round >= exercise.rounds) {
            setRestDisplay(oldRest, 0);
            setRestStatus(oldRest, `All ${exercise.rounds} round(s) complete — no rest needed.`, "done");
            start.disabled = true;
          } else {
            setRestDisplay(oldRest, exercise.restSeconds);
            setRestStatus(oldRest, `Round ${round + 1} of ${exercise.rounds} — tap when the round is done.`);
            start.disabled = false;
          }
        }
        newRest.replaceWith(oldRest);
      }

      grid.appendChild(card);
    });

    section.append(header, grid);
    fragment.appendChild(section);
  });

  workoutContent.replaceChildren(fragment);
  if (preserveCards && activeRest && !activeRest.panel.isConnected) stopActiveRest();
}

let currentDayId = WORKOUT_DATA[0].id;

const programEditor = mountProgramEditor(document.getElementById("program-editor"), {
  getProgram: () => program,
  setProgram(next) {
    if (!saveProgram(next)) return false;
    program = next;
    programDays = resolveDays(program);
    renderDays(programDays, { preserveCards: true });
    activateDay(currentDayId);
    refreshLogViews();
    return true;
  },
  getDay: () => programDays.find((day) => day.id === currentDayId)
});

function activateDay(dayId, focusTab = false) {
  const tabs = Array.from(document.querySelectorAll(".tab-btn"));
  const panels = Array.from(document.querySelectorAll(".day-section"));
  const selectedTab = tabs.find((tab) => tab.dataset.day === dayId) || tabs[0];
  if (!selectedTab) {
    return;
  }

  const selectedId = selectedTab.dataset.day;

  tabs.forEach((tab) => {
    const isActive = tab.dataset.day === selectedId;
    tab.classList.toggle("active", isActive);
    tab.setAttribute("aria-selected", String(isActive));
    tab.tabIndex = isActive ? 0 : -1;
  });

  panels.forEach((panel) => {
    const isActive = panel.id === `panel-${selectedId}`;
    panel.classList.toggle("active", isActive);
    panel.hidden = !isActive;
  });

  if (currentDayId !== selectedId) {
    currentDayId = selectedId;
    programEditor.render();
  }
  storage.set("selectedDay", { dayId: selectedId, dateKey: getLocalDateKey() });
  if (focusTab) {
    selectedTab.focus();
  }
}

// ===== Interaction =====
tabsNav.addEventListener("click", (event) => {
  const tab = event.target.closest(".tab-btn");
  if (!tab) {
    return;
  }
  activateDay(tab.dataset.day);
});

tabsNav.addEventListener("keydown", (event) => {
  const currentTab = event.target.closest(".tab-btn");
  if (!currentTab) {
    return;
  }

  const tabs = Array.from(document.querySelectorAll(".tab-btn"));
  const currentIndex = tabs.indexOf(currentTab);
  let nextIndex;

  if (event.key === "ArrowRight") {
    nextIndex = (currentIndex + 1) % tabs.length;
  } else if (event.key === "ArrowLeft") {
    nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
  } else if (event.key === "Home") {
    nextIndex = 0;
  } else if (event.key === "End") {
    nextIndex = tabs.length - 1;
  } else if (event.key === "Enter" || event.key === " ") {
    activateDay(currentTab.dataset.day);
    return;
  } else {
    return;
  }

  event.preventDefault();
  activateDay(tabs[nextIndex].dataset.day, true);
});

workoutContent.addEventListener("click", async (event) => {
  const copyBtn = event.target.closest(".copy-btn");
  if (!copyBtn) {
    return;
  }

  try {
    const details = JSON.parse(copyBtn.dataset.exercise || "{}");
    const text = `${details.day}\n${details.name}\n${details.stats}\nDifficulty: ${details.difficulty}\n${details.notes}`;

    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const fallbackInput = document.createElement("textarea");
      fallbackInput.value = text;
      fallbackInput.style.position = "fixed";
      fallbackInput.style.left = "-9999px";
      document.body.appendChild(fallbackInput);
      try {
        fallbackInput.select();
        if (!document.execCommand("copy")) {
          throw new Error("Copy failed.");
        }
      } catch {
        throw new Error("Copy failed.");
      } finally {
        fallbackInput.remove();
      }
    }

    copyBtn.textContent = "Copied!";
    copyAnnouncement.textContent = `Copied details for ${details.name}`;
    window.setTimeout(() => {
      copyBtn.textContent = "Copy details";
      copyAnnouncement.textContent = "";
    }, 1200);
  } catch {
    copyBtn.textContent = "Copy failed";
    copyAnnouncement.textContent = "Copy failed. Please try again.";
  }
});

// ===== Log rendering =====
function renderProgress() {
  const todayKey = getLocalDateKey();
  for (const day of programDays) {
    const element = document.getElementById(`progress-${day.id}`);
    /* istanbul ignore next -- the element is always rendered with its day */
    if (!element) continue;
    const { done, total } = sessionProgress(workoutLog, todayKey, exerciseIdentitiesFor(day));
    element.textContent = `Today: ${done} of ${total} exercise(s) complete`;
    element.classList.toggle("complete", total > 0 && done === total);
  }
}

function dayTitleFor(dayId) {
  const day = WORKOUT_DATA.find((item) => item.id === dayId);
  return day ? day.title : "Workout";
}

function renderHistory() {
  const streak = computeStreak(workoutLog);
  streakDisplay.textContent =
    streak > 0
      ? `Current streak: ${streak} day(s) in a row.`
      : "No streak yet — tick off an exercise to start one.";

  const sessions = recentSessions(workoutLog);
  historyEmpty.hidden = sessions.length > 0;

  historyList.replaceChildren(
    ...sessions.map((session) =>
      createElement("li", {
        className: "history-item",
        text: `${session.dateKey} · ${dayTitleFor(session.dayId)} · ${session.completed} of ${session.logged} logged exercise(s) complete `,
        children: [createElement("a", {
          text: "Edit",
          attrs: { href: `progress.html#${session.dateKey}`, "aria-label": `Edit the session of ${session.dateKey}` }
        })]
      })
    )
  );

  clearTodayButton.disabled = !workoutLog[getLocalDateKey()];
}

function refreshCardLogControls({ exerciseKey, legacyExerciseKey, exceptCard } = {}) {
  for (const card of workoutContent.querySelectorAll(".exercise-card")) {
    if (card === exceptCard) continue;
    if (exerciseKey && card.dataset.exerciseKey !== exerciseKey &&
      (!legacyExerciseKey || card.dataset.legacyExerciseKey !== legacyExerciseKey)) continue;
    const controls = card.querySelector(".exercise-log");

    const wasOpen = controls.querySelector(".log-sets").open;
    const active = controls.contains(document.activeElement) ? document.activeElement : null;
    let activeSelector = null;
    if (active?.dataset.logField) activeSelector = `[data-log-field="${active.dataset.logField}"]`;
    else if (active?.dataset.setField) {
      const row = active.closest("[data-set-index]");
      activeSelector = `[data-set-index="${row.dataset.setIndex}"] [data-set-field="${active.dataset.setField}"]`;
    } else if (active?.hasAttribute("data-add-set")) activeSelector = "[data-add-set]";
    else if (active?.hasAttribute("data-remove-set")) {
      activeSelector = `[data-set-index="${active.closest("[data-set-index]").dataset.setIndex}"] [data-remove-set]`;
    }

    const refreshed = createCardLogControls(card);
    refreshed.querySelector(".log-sets").open = wasOpen;
    controls.replaceWith(refreshed);
    if (activeSelector) {
      const focusTarget = refreshed.querySelector(activeSelector) || refreshed.querySelector("[data-add-set]");
      focusTarget.focus();
    }
  }
}

function refreshLogViews() {
  renderProgress();
  renderHistory();
}

// The log controls convert with the unit they were bound with, so their
// listeners are replaced whenever the unit changes.
let logControlListeners;

function bindCardLogControls(inputUnit = unit) {
  logControlListeners?.abort();
  logControlListeners = new AbortController();
  const { signal } = logControlListeners;
  const container = {
    addEventListener: (type, listener) => workoutContent.addEventListener(type, listener, { signal })
  };

  bindLogControls(container, {
    unit: inputUnit,
    getEntry: ({ dataset }) => getEntry(workoutLog, getLocalDateKey(), dataset.exerciseKey, dataset.legacyExerciseKey),
    applyPatch(card, patch) {
      const { dataset } = card;
      try {
        workoutLog = updateEntry(workoutLog, getLocalDateKey(), dataset.dayId, dataset.exerciseKey, patch, dataset.legacyExerciseKey);
      } catch {
        refreshCardLogControls({ exerciseKey: dataset.exerciseKey, legacyExerciseKey: dataset.legacyExerciseKey });
        refreshLogViews();
        streakDisplay.textContent = "Could not save workout log.";
        return false;
      }
      refreshCardLogControls({
        exerciseKey: dataset.exerciseKey,
        legacyExerciseKey: dataset.legacyExerciseKey,
        exceptCard: card
      });
      refreshLogViews();
      return true;
    },
    createControls: createCardLogControls
  });
}

bindCardLogControls();

// Replacing a focused control resets the browser's native change tracking.
// Persist its carried draft on the next blur, but never when it is replaced
// again by a storage refresh or after its ordinary change handler has run.
const carriedLogInputs = new WeakMap();
workoutContent.addEventListener("input", (event) => {
  carriedLogInputs.delete(event.target);
});
workoutContent.addEventListener("change", (event) => {
  const input = event.target;
  const draft = carriedLogInputs.get(input);
  if (!draft) return;
  carriedLogInputs.delete(input);
  if (input.value !== draft.display) return;
  event.stopImmediatePropagation();
  if (draft.badInput) {
    input.classList.add("is-invalid");
    input.setAttribute("aria-invalid", "true");
    return;
  }
  // Validate and save the original input in its original unit. Its rounded
  // display in the new unit may not satisfy that unit's half-unit step.
  input.value = draft.raw;
  bindCardLogControls(draft.unit);
  try {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  } finally {
    bindCardLogControls();
    input.value = draft.display;
    if (input.isConnected && input.dataset.setField) {
      // The shared handler derived totals using the draft's original unit.
      const card = input.closest(".exercise-card");
      const selector = ".log-fields [data-log-field=weight]";
      card.querySelector(selector).value = createCardLogControls(card).querySelector(selector).value;
    }
  }
}, true);
workoutContent.addEventListener("focusout", (event) => {
  const input = event.target;
  if (carriedLogInputs.has(input) && input.isConnected) input.dispatchEvent(new Event("change", { bubbles: true }));
});

// What has been typed into the focused log field but not yet committed.
function pendingLogValue() {
  const input = document.activeElement;
  if (!workoutContent.contains(input) || !input.matches(".log-input")) return null;
  const carried = carriedLogInputs.get(input);
  if (carried && input.value === carried.display) return carried;
  const card = input.closest(".exercise-card");
  const index = [...card.querySelectorAll(".log-input")].indexOf(input);
  const saved = createCardLogControls(card).querySelectorAll(".log-input")[index].value;
  const badInput = input.validity.badInput;
  return input.value === saved && !badInput ? null : { raw: input.value, unit, badInput };
}

// Switches units in place: a reload would discard running rest timers and
// anything typed but not saved, such as calculator weights.
function syncUnit({ preservePending }) {
  const next = loadUnit();
  if (next === unit) return;
  const oldUnit = unit;

  const convert = (value) => {
    const number = toNumber(value);
    return number === null ? value : String(toDisplayWeight(toKilograms(number, oldUnit), next));
  };
  const target = convert(plateTargetInput.value);
  const bar = toNumber(plateBarInput.value) === DEFAULT_BAR[unit]
    ? String(DEFAULT_BAR[next])
    : convert(plateBarInput.value);
  const pending = preservePending ? pendingLogValue() : null;
  carriedLogInputs.delete(document.activeElement);

  unit = next;
  applyUnit();
  plateTargetInput.value = target;
  plateBarInput.value = bar;
  renderCalculator();
  showProfileWeight(profileWeight);
  refreshCardLogControls();
  // Carried over without saving: changing the unit must not write the log.
  if (pending !== null) {
    const input = document.activeElement;
    const { logField, setField } = input.dataset;
    const number = toNumber(pending.raw);
    input.value = (logField === "weight" || setField === "weight") && number !== null
      ? String(toDisplayWeight(toKilograms(number, pending.unit), next))
      : pending.raw;
    carriedLogInputs.set(input, { ...pending, display: input.value });
    input.classList.toggle("is-invalid", pending.badInput);
    input.setAttribute("aria-invalid", pending.badInput ? "true" : "false");
  }
  refreshLogViews();
  bindCardLogControls();
}

// Another tab (the progress or settings page, or a restored backup) changed
// stored data: pick it up so this page does not keep showing or saving stale data.
window.addEventListener("storage", (event) => {
  if (event.key === WORKOUT_LOG_KEY || event.key === null) {
    workoutLog = loadLog();
  }
  // Only displays the profile: writing it back would echo between open tabs.
  if (event.key === "profile" || event.key === null) showProfile({ keepBlank: true });
  if (event.key === Common.UNIT_KEY || event.key === null) syncUnit({ preservePending: event.key !== null });
  if (event.key === WORKOUT_LOG_KEY) {
    refreshCardLogControls();
    refreshLogViews();
    return;
  }
  if (event.key !== Program.PROGRAM_KEY && event.key !== null) return;

  program = loadProgram();
  programDays = resolveDays(program);
  renderTabs(programDays);
  renderDays(programDays);
  activateDay(currentDayId);
  programEditor.render();
  refreshLogViews();
});

clearTodayButton.addEventListener("click", () => {
  try {
    workoutLog = clearSession(workoutLog, getLocalDateKey());
  } catch {
    refreshCardLogControls();
    refreshLogViews();
    streakDisplay.textContent = "Could not save workout log.";
    return;
  }
  renderDays(programDays);
  activateDay(currentDayId);
  refreshLogViews();
});

// Display preferences are edited on the settings page, so they are read back
// from storage here — on load and whenever the page is shown again (including
// when it comes back from the browser's back/forward cache after a settings
// change).
function applyVisibilityPreferences() {
  const prefs = loadPrefs();
  workoutContent.classList.toggle("hidden-notes", !prefs.showNotes);
  workoutContent.classList.toggle("hidden-difficulty", !prefs.showDifficulty);
  workoutContent.classList.toggle("no-animation", !prefs.animate);
}

window.addEventListener("pageshow", applyVisibilityPreferences);
Common.reloadIfOutdated([WORKOUT_LOG_KEY, Program.PROGRAM_KEY, Common.UNIT_KEY, "profile"]);

// The profile stores kilograms; only an actual edit of the field converts, so
// showing pounds never makes the stored value drift.
let profileWeight = "";

function showProfileWeight(kilograms) {
  profileWeight = kilograms;
  weightInput.value = unit === "lb" && kilograms !== "" ? String(toDisplayWeight(Number(kilograms), unit)) : kilograms;
}

function applyProfilePreferences() {
  storage.set("profile", {
    name: nameInput.value,
    age: ageInput.value,
    ethnicity: ethnicityInput.value,
    height: heightInput.value,
    weight: profileWeight
  });
}

nameInput.addEventListener("input", applyProfilePreferences);
ageInput.addEventListener("input", applyProfilePreferences);
ethnicityInput.addEventListener("change", applyProfilePreferences);
heightInput.addEventListener("input", applyProfilePreferences);
weightInput.addEventListener("input", () => {
  const value = toNumber(weightInput.value);
  profileWeight = value === null ? "" : String(toKilograms(value, unit));
  applyProfilePreferences();
});

const PROFILE_DEFAULTS = { name: "Tito", age: "42", ethnicity: "Indian", height: "5'11\"", weight: "77" };

document.getElementById("reset-profile-btn").addEventListener("click", function () {
  nameInput.value = PROFILE_DEFAULTS.name;
  ageInput.value = PROFILE_DEFAULTS.age;
  ethnicityInput.value = PROFILE_DEFAULTS.ethnicity;
  heightInput.value = PROFILE_DEFAULTS.height;
  showProfileWeight(PROFILE_DEFAULTS.weight);
  applyProfilePreferences();
});

// ===== Rest Timer =====
const restSecondsInput = document.getElementById("rest-seconds");
const startTimerButton = document.getElementById("start-timer");
const stopTimerButton = document.getElementById("stop-timer");
const timerDisplay = document.getElementById("timer-display");
const timerStatus = document.getElementById("timer-status");

let timerHandle = null;
let remainingSeconds = Number(restSecondsInput.value) || 90;

function updateTimerDisplay(seconds) {
  timerDisplay.textContent = formatSeconds(seconds);
}

function setTimerStatus(text, kind) {
  timerStatus.textContent = text;
  timerStatus.className = `timer-status${kind ? ` ${kind}` : ""}`;
}

function playNotificationTone() {
  try {
    const audioContext = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(880, audioContext.currentTime);
    gain.gain.setValueAtTime(0.15, audioContext.currentTime);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start();
    oscillator.stop(audioContext.currentTime + 0.25);
  } catch {
    // If audio is blocked by browser settings, keep visual notification only.
  }
}

function stopTimer(message = "Stopped.", kind = "") {
  if (timerHandle) {
    clearInterval(timerHandle);
    timerHandle = null;
  }
  setTimerStatus(message, kind);
}

function startTimer() {
  const inputSeconds = Number(restSecondsInput.value);
  if (!Number.isFinite(inputSeconds) || inputSeconds < 5) {
    setTimerStatus("Please enter at least 5 seconds.", "error");
    return;
  }

  remainingSeconds = Math.floor(inputSeconds);
  storage.set("timerSeconds", remainingSeconds);
  updateTimerDisplay(remainingSeconds);
  stopTimer("Running...");

  timerHandle = window.setInterval(() => {
    remainingSeconds -= 1;
    updateTimerDisplay(remainingSeconds);

    if (remainingSeconds <= 0) {
      stopTimer("Rest complete!", "done");
      playNotificationTone();
    }
  }, 1000);
}

startTimerButton.addEventListener("click", startTimer);
stopTimerButton.addEventListener("click", () => stopTimer());

// ===== Per-exercise rest timers =====
// Only one rest timer runs at a time: starting a rest anywhere stops the one
// that was already counting down, so the page never ticks two countdowns.
let activeRest = null;

function restPanelState(panel) {
  return {
    rounds: Number(panel.dataset.restRounds),
    restSeconds: Number(panel.dataset.restSeconds),
    round: Number(panel.dataset.restRound)
  };
}

function setRestStatus(panel, text, kind = "") {
  const status = panel.querySelector(".rest-status");
  status.textContent = text;
  status.className = `rest-status${kind ? ` ${kind}` : ""}`;
}

function setRestDisplay(panel, seconds) {
  panel.querySelector(".rest-display").textContent = formatSeconds(seconds);
}

// A rest cut short by starting another exercise's rest would otherwise keep a
// frozen countdown and a "resting…" status, so reset it to its idle state.
function markRestInterrupted(panel) {
  const { rounds, restSeconds, round } = restPanelState(panel);
  setRestDisplay(panel, restSeconds);
  setRestStatus(panel, `Rest interrupted — start round ${round + 1} of ${rounds}.`);
}

function stopActiveRest({ interrupted = false } = {}) {
  if (!activeRest) return;
  const { panel } = activeRest;
  clearInterval(activeRest.handle);
  panel.classList.remove("resting");
  panel.querySelector(".rest-skip").disabled = true;
  activeRest = null;
  if (interrupted) markRestInterrupted(panel);
}

function startRestAfterRound(panel) {
  if (activeRest?.panel === panel) return;
  stopActiveRest({ interrupted: true });

  const { rounds, restSeconds, round } = restPanelState(panel);
  const completedRounds = round + 1;
  panel.dataset.restRound = String(completedRounds);

  if (completedRounds >= rounds) {
    setRestDisplay(panel, 0);
    setRestStatus(panel, `All ${rounds} round(s) complete — no rest needed.`, "done");
    panel.querySelector(".rest-start").disabled = true;
    return;
  }

  let remainingRestSeconds = restSeconds;
  setRestDisplay(panel, remainingRestSeconds);
  setRestStatus(panel, `Round ${completedRounds} of ${rounds} done — resting…`);
  panel.classList.add("resting");
  panel.querySelector(".rest-skip").disabled = false;

  const handle = window.setInterval(() => {
    remainingRestSeconds -= 1;
    setRestDisplay(panel, remainingRestSeconds);

    if (remainingRestSeconds <= 0) {
      stopActiveRest();
      const { rounds: currentRounds, round: currentRound } = restPanelState(panel);
      if (currentRound >= currentRounds) {
        setRestStatus(panel, `All ${currentRounds} round(s) complete — no rest needed.`, "done");
        panel.querySelector(".rest-start").disabled = true;
      } else {
        setRestStatus(panel, `Rest complete — start round ${currentRound + 1} of ${currentRounds}.`, "done");
      }
      playNotificationTone();
    }
  }, 1000);

  activeRest = { panel, handle };
}

function skipRest(panel) {
  const { rounds, round } = restPanelState(panel);
  stopActiveRest();
  setRestDisplay(panel, 0);
  setRestStatus(panel, `Rest skipped — start round ${round + 1} of ${rounds}.`);
}

workoutContent.addEventListener("click", (event) => {
  const restStart = event.target.closest("[data-rest-start]");
  if (restStart) {
    startRestAfterRound(restStart.closest(".exercise-rest"));
    return;
  }

  const restSkip = event.target.closest("[data-rest-skip]");
  if (restSkip) {
    skipRest(restSkip.closest(".exercise-rest"));
  }
});

// ===== Plate and warm-up calculator =====
const plateTargetInput = document.getElementById("plate-target");
const plateBarInput = document.getElementById("plate-bar");
const plateResult = document.getElementById("plate-result");
const warmupList = document.getElementById("warmup-list");

function describePlates(weight, bar) {
  const { plates, loaded } = platesPerSide(weight, bar, unit);
  const text = plates.length > 0 ? `${plates.join(" + ")} per side` : "empty bar";
  return loaded === weight ? text : `${text} (makes ${loaded} ${unit})`;
}

function renderCalculator() {
  const target = toNumber(plateTargetInput.value);
  const bar = toNumber(plateBarInput.value);
  warmupList.replaceChildren();

  if (target === null || bar === null || bar < 0 || target < bar || target > Number(plateTargetInput.max)) {
    plateResult.textContent = "Enter a target that is at least the weight of the bar.";
    return;
  }

  plateResult.textContent = `${target} ${unit}: ${describePlates(target, bar)}`;
  warmupList.replaceChildren(...warmupRamp(target, bar, unit).map(({ weight, reps }) =>
    createElement("li", { text: `${reps} × ${weight} ${unit} — ${describePlates(weight, bar)}` })
  ));
}

plateTargetInput.addEventListener("input", renderCalculator);
plateBarInput.addEventListener("input", renderCalculator);

function applyUnit() {
  for (const label of document.querySelectorAll("[data-unit]")) label.textContent = unit;
  weightInput.setAttribute("aria-label", unit === "lb" ? "Weight in pounds" : "Weight in kilograms");
  weightInput.max = String(toDisplayWeight(500, unit));
  plateTargetInput.max = String(toDisplayWeight(999, unit));
  plateBarInput.value = String(DEFAULT_BAR[unit]);
}

// ===== Initialization =====
// Fills the profile fields from storage without writing to it.
// Live sync keeps blank fields, which the other tab may still be editing.
function showProfile({ keepBlank = false } = {}) {
  const savedProfile = storage.get("profile", PROFILE_DEFAULTS);
  const pick = (field) => (keepBlank ? savedProfile[field] ?? PROFILE_DEFAULTS[field] : savedProfile[field] || PROFILE_DEFAULTS[field]);
  nameInput.value = pick("name");
  ageInput.value = pick("age");
  ethnicityInput.value = pick("ethnicity");
  if (!ethnicityInput.value) ethnicityInput.value = "Indian";
  heightInput.value = pick("height");
  showProfileWeight(pick("weight"));
}

function initWorkoutProgram() {
  /* istanbul ignore next */
  if (!Array.isArray(WORKOUT_DATA) || WORKOUT_DATA.length === 0) {
    /* istanbul ignore next */
    workoutContent.textContent = "Workout program data is unavailable right now.";
    /* istanbul ignore next */
    return;
  }

  applyUnit();
  renderCalculator();
  renderTabs(programDays);
  renderDays(programDays);
  programEditor.render();

  applyVisibilityPreferences();

  showProfile();
  applyProfilePreferences();

  activateDay(getInitialDayId());
  refreshLogViews();

  const savedTimerSeconds = storage.get("timerSeconds", 90);
  restSecondsInput.value = Number(savedTimerSeconds) || 90;
  updateTimerDisplay(Number(restSecondsInput.value));
}

initWorkoutProgram();

// ===== Test Exports =====
/* istanbul ignore next */
if (typeof module !== "undefined") {
  module.exports = {
    _test: {
      ...Common,
      ...Log,
      createSvg,
      activateDay,
      getTodayDayId,
      renderDays,
      renderProgress,
      renderHistory,
      refreshLogViews,
      lastPerformanceText,
      dayTitleFor,
      WORKOUT_DATA
    }
  };
}
})();
