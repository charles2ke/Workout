// Progress page: charts and records per exercise, the training calendar, the
// editor for past sessions, body measurements and calendar reminders.
//
// Loaded as a plain <script> after the shared modules.

// Wrapped in an IIFE: these files are loaded as plain <script> tags, which share
// one global scope, so top-level declarations would otherwise collide.
(function () {

/* istanbul ignore next -- browser global in the page, require() under Jest */
const Common = (typeof window !== "undefined" && window.WorkoutCommon) || require("./common.js");

/* istanbul ignore next -- browser global in the page, require() under Jest */
const WorkoutLog = (typeof window !== "undefined" && window.WorkoutLog) || require("./workout-log.js");

/* istanbul ignore next -- browser global in the page, require() under Jest */
const Program = (typeof window !== "undefined" && window.WorkoutProgram) || require("./program.js");

/* istanbul ignore next -- browser global in the page, require() under Jest */
const Training = (typeof window !== "undefined" && window.TrainingCore) || require("./training-core.js");

/* istanbul ignore next -- browser global in the page, require() under Jest */
const { createLogControls, bindLogControls } = (typeof window !== "undefined" && window.LogUi) || require("./log-ui.js");

const { createElement, getLocalDateKey, round, toNumber, loadUnit, toDisplayWeight, toKilograms, saveTextFile } = Common;
const { WORKOUT_LOG_KEY, loadLog, getEntry, updateEntry, clearSession } = WorkoutLog;
const { METRICS } = Training;

const byId = (id) => document.getElementById(id);
const exerciseSelect = byId("chart-exercise");
const metricSelect = byId("chart-metric");
const sessionHeading = byId("session-heading");
const sessionCards = byId("session-cards");
const sessionExercise = byId("session-exercise");
const sessionStatus = byId("session-status");
const deleteSessionButton = byId("delete-session");
const bodyForm = byId("body-form");
const bodyDate = byId("body-date");
const bodyWeight = byId("body-weight");
const bodyFat = byId("body-fat");
const bodyStatus = byId("body-status");

let unit = loadUnit();
let program = Program.loadProgram();
let log = loadLog();
let measurements = Training.loadMeasurements();
let selectedDate = getLocalDateKey();
let visibleMonth = selectedDate.slice(0, 7);
const addSessionButton = byId("add-session-exercise");

const exerciseName = (key) => Program.exerciseName(program, key);

function setStatus(element, message, state) {
  element.textContent = message;
  element.className = `timer-status ${state}`;
}

// ===== Charts =====
const CHART = { width: 480, height: 200, left: 76, right: 12, top: 16, bottom: 32 };

function createSvg(tag, attrs, text) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, String(value));
  if (text !== undefined) element.textContent = text;
  return element;
}

// `points` are { dateKey, value }, oldest first and never empty. The same
// numbers follow as a table, for screen readers and exact values.
function createChart(title, points, suffix) {
  const times = points.map(({ dateKey }) => Date.parse(dateKey));
  const values = points.map(({ value }) => value);
  const [firstTime, lastTime] = [times[0], times[times.length - 1]];
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const { width, height, left, right, top, bottom } = CHART;
  // A single day or an unchanged value has no range to scale by: centre it.
  const scale = (value, from, to, start, end) => (from === to ? (start + end) / 2 : start + ((value - from) / (to - from)) * (end - start));
  const x = (time) => round(scale(time, firstTime, lastTime, left, width - right), 1);
  const y = (value) => round(scale(value, low, high, height - bottom, top), 1);
  const format = (value) => `${value}${suffix}`;

  const first = points[0];
  const last = points[points.length - 1];
  const svg = createSvg("svg", {
    viewBox: `0 0 ${width} ${height}`,
    role: "img",
    "aria-label": `${title}: ${format(first.value)} on ${first.dateKey} to ${format(last.value)} on ${last.dateKey}, highest ${format(high)}.`
  });
  for (const value of new Set([low, high])) {
    svg.append(
      createSvg("line", { class: "chart-grid", x1: left, x2: width - right, y1: y(value), y2: y(value) }),
      createSvg("text", { class: "chart-label", x: left - 8, y: y(value) + 4, "text-anchor": "end" }, String(value))
    );
  }
  svg.append(createSvg("polyline", { class: "chart-line", points: points.map(({ value }, index) => `${x(times[index])},${y(value)}`).join(" ") }));
  points.forEach(({ dateKey, value }, index) => {
    const dot = createSvg("circle", { class: "chart-dot", cx: x(times[index]), cy: y(value), r: 4 });
    dot.append(createSvg("title", {}, `${dateKey}: ${format(value)}`));
    svg.append(dot);
  });
  svg.append(createSvg("text", { class: "chart-label", x: left, y: height - 8 }, first.dateKey));
  if (points.length > 1) {
    svg.append(createSvg("text", { class: "chart-label", x: width - right, y: height - 8, "text-anchor": "end" }, last.dateKey));
  }

  const row = (cells, tag) => createElement("tr", { children: cells.map((text) => createElement(tag, { text })) });
  return [
    createElement("h3", { text: `${title}${suffix && ` (${suffix.trim()})`}` }),
    svg,
    createElement("details", {
      children: [
        createElement("summary", { text: "Show the numbers" }),
        createElement("table", {
          className: "chart-table",
          children: [
            createElement("thead", { children: [row(["Date", title], "th")] }),
            createElement("tbody", { children: [...points].reverse().map(({ dateKey, value }) => row([dateKey, format(value)], "td")) })
          ]
        })
      ]
    })
  ];
}

function metricValue(metric, value) {
  return metric.weight ? toDisplayWeight(value, unit) : value;
}

function fillSelect(select, options) {
  const previous = select.value;
  select.replaceChildren(...options.map(({ value, text }) => createElement("option", { text, attrs: { value } })));
  if (options.some(({ value }) => value === previous)) select.value = previous;
}

function renderExerciseChart() {
  const history = Training.exerciseHistory(log, exerciseSelect.value);
  const records = Training.personalRecords(history);
  // Reps-only exercises have no weight charts to offer.
  fillSelect(metricSelect, records.map(({ id, label }) => ({ value: id, text: label })));

  byId("record-list").replaceChildren(...records.map((record) => {
    const suffix = record.weight ? ` ${unit}` : "";
    return createElement("li", {
      className: "history-item",
      text: `${record.label}: ${metricValue(record, record.best.value)}${suffix} on ${record.best.dateKey}`
    });
  }));

  const metric = METRICS.find(({ id }) => id === metricSelect.value);
  const points = Training.metricPoints(history, metric.id).map(({ dateKey, value }) => ({ dateKey, value: metricValue(metric, value) }));
  byId("exercise-chart").replaceChildren(...createChart(metric.label, points, metric.weight ? ` ${unit}` : ""));
}

function renderCharts() {
  const options = Training.loggedExerciseKeys(log)
    .filter((key) => Training.exerciseHistory(log, key).length > 0)
    .map((key) => ({ value: key, text: exerciseName(key) }))
    .sort((a, b) => a.text.localeCompare(b.text));
  byId("chart-empty").hidden = options.length > 0;
  byId("chart-panel").hidden = options.length === 0;
  fillSelect(exerciseSelect, options);
  if (options.length > 0) renderExerciseChart();
}

exerciseSelect.addEventListener("change", renderExerciseChart);
metricSelect.addEventListener("change", renderExerciseChart);

// ===== Calendar =====
function createCalendarCell(cell) {
  if (!cell) return createElement("td");
  const { dateKey, day, logged } = cell;
  const button = createElement("button", {
    className: `calendar-day${logged > 0 ? " logged" : ""}`,
    text: String(day),
    attrs: {
      type: "button",
      "data-date": dateKey,
      "aria-pressed": String(dateKey === selectedDate),
      "aria-label": `${dateKey}, ${logged > 0 ? `${logged} exercise(s) logged` : "nothing logged"}`
    }
  });
  button.disabled = logged === 0 && dateKey > getLocalDateKey();
  return createElement("td", { children: [button] });
}

function renderCalendar() {
  const [year, month] = visibleMonth.split("-").map(Number);
  byId("calendar-month").textContent = new Date(year, month - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
  byId("calendar-body").replaceChildren(...Training.calendarMonth(visibleMonth, log).map((week) =>
    createElement("tr", { children: week.map(createCalendarCell) })
  ));
}

function showMonth(offset) {
  visibleMonth = Training.shiftMonthKey(visibleMonth, offset);
  renderCalendar();
}

byId("previous-month").addEventListener("click", () => showMonth(-1));
byId("next-month").addEventListener("click", () => showMonth(1));
byId("calendar-body").addEventListener("click", (event) => {
  const button = event.target.closest("[data-date]");
  if (!button) return;
  selectDate(button.dataset.date);
  sessionHeading.focus();
});

// ===== Session editor =====
function createSessionControls({ dataset: { exerciseKey: key } }) {
  return createLogControls({ name: exerciseName(key), entry: getEntry(log, selectedDate, key), unit });
}

function createSessionCard(key) {
  const name = exerciseName(key);
  const card = createElement("article", {
    className: "session-card",
    attrs: { "data-exercise-key": key },
    children: [
      createElement("div", {
        className: "history-head",
        children: [
          createElement("h3", { text: name }),
          createElement("button", {
            className: "button danger",
            text: "Remove",
            attrs: { type: "button", "data-remove-entry": "", "aria-label": `Remove ${name} from this session` }
          })
        ]
      })
    ]
  });
  card.append(createSessionControls(card));
  return card;
}

// Exercises can only be added once per session, and only stay once something is
// recorded for them.
function renderSessionPicker() {
  const shown = [...sessionCards.children].map((card) => card.dataset.exerciseKey);
  const options = Program.libraryFor(program)
    .filter(({ id }) => !shown.includes(id))
    .map(({ id, name }) => ({ value: id, text: name }));
  fillSelect(sessionExercise, options);
  addSessionButton.disabled = options.length === 0;
  deleteSessionButton.disabled = !log[selectedDate];
}

function renderSession() {
  sessionHeading.textContent = `Session of ${selectedDate}`;
  const session = log[selectedDate];
  sessionCards.replaceChildren(...(session ? Object.keys(session.entries).map(createSessionCard) : []));
  setStatus(sessionStatus, session ? "Changes are saved as you make them." : "Nothing logged on this day. Add an exercise to record it.", "");
  renderSessionPicker();
}

function selectDate(dateKey) {
  selectedDate = dateKey;
  visibleMonth = dateKey.slice(0, 7);
  renderCalendar();
  renderSession();
}

function patchSession(key, patch) {
  const dayId = log[selectedDate] ? log[selectedDate].dayId : Training.dayIdFor(selectedDate);
  try {
    log = updateEntry(log, selectedDate, dayId, key, patch);
  } catch {
    log = loadLog();
    renderAll();
    setStatus(sessionStatus, "Could not save session in this browser.", "error");
    return false;
  }
  renderCharts();
  renderCalendar();
  renderSessionPicker();
  return true;
}

bindLogControls(sessionCards, {
  unit: () => unit,
  getEntry: ({ dataset }) => getEntry(log, selectedDate, dataset.exerciseKey),
  applyPatch: ({ dataset }, patch) => patchSession(dataset.exerciseKey, patch),
  createControls: createSessionControls
});

sessionCards.addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove-entry]");
  if (!button) return;
  const card = button.closest("[data-exercise-key]");
  const { exerciseKey: key } = card.dataset;
  if (!window.confirm(`Remove ${exerciseName(key)} from the session of ${selectedDate}?`)) return;
  if (!patchSession(key, { done: false, sets: null, reps: null, weight: null, setList: [] })) return;
  card.remove();
  renderSessionPicker();
  setStatus(sessionStatus, `${exerciseName(key)} removed.`, "done");
  sessionHeading.focus();
});

byId("add-session-exercise").addEventListener("click", () => {
  if (!sessionExercise.value) return;
  const card = createSessionCard(sessionExercise.value);
  sessionCards.append(card);
  renderSessionPicker();
  setStatus(sessionStatus, "Enter what you did; it is saved with the first value.", "");
  card.querySelector(".log-check").focus();
});

deleteSessionButton.addEventListener("click", () => {
  if (!window.confirm(`Delete everything logged on ${selectedDate}? This cannot be undone.`)) return;
  try {
    log = clearSession(log, selectedDate);
    renderAll();
    setStatus(sessionStatus, "Session deleted.", "done");
  } catch {
    log = loadLog();
    renderAll();
    setStatus(sessionStatus, "Could not save session in this browser.", "error");
  }
  sessionHeading.focus();
});

// ===== Body measurements =====
function renderMeasurements() {
  const series = [
    { id: "weight-chart", field: "weight", title: "Body weight", suffix: ` ${unit}`, convert: (value) => toDisplayWeight(value, unit) },
    { id: "fat-chart", field: "bodyFat", title: "Body fat", suffix: " %", convert: (value) => value }
  ];
  for (const { id, field, title, suffix, convert } of series) {
    const points = Training.measurementPoints(measurements, field).map(({ dateKey, value }) => ({ dateKey, value: convert(value) }));
    byId(id).replaceChildren(...(points.length > 0 ? createChart(title, points, suffix) : []));
  }

  byId("body-list").replaceChildren(...Object.keys(measurements).sort().reverse().map((dateKey) => {
    const { weight, bodyFat: fat } = measurements[dateKey];
    const parts = [];
    if (weight !== null) parts.push(`${toDisplayWeight(weight, unit)} ${unit}`);
    if (fat !== null) parts.push(`${fat}% body fat`);
    return createElement("li", {
      className: "history-item",
      text: `${dateKey} · ${parts.join(" · ")} `,
      children: [createElement("button", {
        className: "button danger",
        text: "Delete",
        attrs: { type: "button", "data-delete-measurement": dateKey, "aria-label": `Delete the measurement of ${dateKey}` }
      })]
    });
  }));
}

function storeMeasurements(next, message) {
  const saved = Training.saveMeasurements(next);
  if (saved) measurements = next;
  renderMeasurements();
  setStatus(bodyStatus, saved ? message : "Could not save in this browser.", saved ? "done" : "error");
}

bodyForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const typedWeight = toNumber(bodyWeight.value);
  const measurement = Training.sanitizeMeasurement({
    weight: typedWeight === null ? null : toKilograms(typedWeight, unit),
    bodyFat: bodyFat.value
  });
  if (!measurement) {
    setStatus(bodyStatus, "Enter a weight or a body-fat percentage.", "error");
    return;
  }
  // Measuring one value later in the day keeps the other.
  const existing = measurements[bodyDate.value];
  if (existing) {
    for (const field of Object.keys(measurement)) measurement[field] = measurement[field] ?? existing[field];
  }
  storeMeasurements({ ...measurements, [bodyDate.value]: measurement }, "Measurement saved.");
  bodyWeight.value = "";
  bodyFat.value = "";
});

byId("body-list").addEventListener("click", (event) => {
  const button = event.target.closest("[data-delete-measurement]");
  if (!button) return;
  const rest = { ...measurements };
  delete rest[button.dataset.deleteMeasurement];
  storeMeasurements(rest, "Measurement deleted.");
});

// ===== Reminders =====
byId("download-reminders").addEventListener("click", async () => {
  const time = byId("reminder-time").value;
  const status = byId("reminder-status");
  if (!time) {
    setStatus(status, "Choose a time first.", "error");
    return;
  }
  const calendar = Training.buildReminderCalendar(Program.resolveDays(program), time);
  setStatus(status, await saveTextFile("workout-reminders.ics", "text/calendar", calendar), "done");
});

// ===== Initialization =====
function renderAll() {
  renderCharts();
  renderCalendar();
  renderSession();
  renderMeasurements();
}

// The history on the workout page links to a session as progress.html#<date>.
function applyHash() {
  const dateKey = window.location.hash.slice(1);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || Common.shiftDateKey(dateKey, 0) !== dateKey) return;
  selectDate(dateKey);
  byId("session-editor").scrollIntoView();
}

function applyUnit(previousUnit = unit) {
  if (bodyWeight.value !== "" && previousUnit !== unit) {
    bodyWeight.value = String(toDisplayWeight(toKilograms(Number(bodyWeight.value), previousUnit), unit));
  }
  for (const label of document.querySelectorAll("[data-unit]")) label.textContent = unit;
  bodyWeight.min = String(toDisplayWeight(1, unit));
  bodyWeight.max = String(toDisplayWeight(500, unit));
}

// Another tab logged something: pick it up so edits here do not undo it.
window.addEventListener("storage", (event) => {
  if (event.key === null) {
    const previousUnit = unit;
    log = loadLog();
    measurements = Training.loadMeasurements();
    program = Program.loadProgram();
    unit = loadUnit();
    applyUnit(previousUnit);
    renderAll();
    return;
  }
  if (event.key === WORKOUT_LOG_KEY) {
    log = loadLog();
    renderAll();
  } else if (event.key === Training.MEASUREMENTS_KEY) {
    measurements = Training.loadMeasurements();
    renderMeasurements();
  } else if (event.key === Program.PROGRAM_KEY) {
    program = Program.loadProgram();
    renderAll();
  } else if (event.key === Common.UNIT_KEY) {
    const previousUnit = unit;
    unit = loadUnit();
    applyUnit(previousUnit);
    renderAll();
  }
});
window.addEventListener("hashchange", applyHash);
Common.reloadIfOutdated([WORKOUT_LOG_KEY, Program.PROGRAM_KEY, Common.UNIT_KEY, Training.MEASUREMENTS_KEY]);

applyUnit();
bodyDate.value = selectedDate;
bodyDate.max = selectedDate;
renderAll();
applyHash();
})();
