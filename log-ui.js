// Log controls for one exercise on one day: done, sets/reps/weight totals, and
// optional per-set detail (set type, RPE). Shared by the workout page, which
// logs today, and the progress page, which corrects earlier sessions.
//
// Loaded as a plain <script> after workout-log.js; publishes `window.LogUi`.

// Wrapped in an IIFE: these files are loaded as plain <script> tags, which share
// one global scope, so top-level declarations would otherwise collide.
(function () {

/* istanbul ignore next -- browser global in the page, require() under Jest */
const { createElement, toNumber, toDisplayWeight } = (typeof window !== "undefined" && window.WorkoutCommon) || require("./common.js");

/* istanbul ignore next -- browser global in the page, require() under Jest */
const { logFieldsFor, RPE_FIELD, SET_TYPES, MAX_SETS, validateLogValue } = (typeof window !== "undefined" && window.WorkoutLog) || require("./workout-log.js");

function displayValue(field, value, unit) {
  if (value === null) return "";
  return String(field === "weight" ? toDisplayWeight(value, unit) : value);
}

function createNumberInput({ field, min, max, step }, value, unit, attrs) {
  const input = createElement("input", {
    className: "log-input",
    attrs: {
      type: "number",
      min: String(min),
      max: String(max),
      step: String(step),
      inputmode: "decimal",
      ...attrs
    }
  });
  input.value = displayValue(field, value, unit);
  return input;
}

// One side of a counter-style control: taps adjust the sibling number input by
// a single step and re-use the existing change handler to persist the value.
function createStepperButton(field, delta, label, exerciseName, disabled) {
  const decreasing = delta < 0;
  const button = createElement("button", {
    className: `stepper-btn${decreasing ? " decrease" : " increase"}`,
    text: decreasing ? "\u2212" : "+",
    attrs: {
      type: "button",
      "data-step-field": field,
      "data-step-delta": String(delta),
      "aria-label": `${decreasing ? "Decrease" : "Increase"} ${label.toLowerCase()} for ${exerciseName}`
    }
  });
  button.disabled = disabled;
  return button;
}

function createSetRow(set, index, name, unit) {
  const label = `set ${index + 1} of ${name}`;
  const type = createElement("select", {
    className: "log-select",
    attrs: { "data-set-field": "type", "aria-label": `Type of ${label}` },
    children: SET_TYPES.map(({ id, label: text }) => createElement("option", { text, attrs: { value: id } }))
  });
  type.value = set.type;

  const specs = [...logFieldsFor(unit).filter(({ field }) => field !== "sets"), RPE_FIELD];
  const inputs = specs.map((spec) =>
    createElement("label", {
      className: "log-field",
      text: spec.label,
      children: [createNumberInput(spec, set[spec.field], unit, {
        "data-set-field": spec.field,
        "aria-label": `${spec.label} for ${label}`
      })]
    })
  );

  return createElement("li", {
    className: "log-set",
    attrs: { "data-set-index": String(index) },
    children: [
      type,
      ...inputs,
      createElement("button", {
        className: "stepper-btn",
        text: "×",
        attrs: { type: "button", "data-remove-set": "", "aria-label": `Remove ${label}` }
      })
    ]
  });
}

function createSetDetails(name, entry, unit) {
  const setList = entry.setList || [];
  const addButton = createElement("button", {
    className: "button secondary",
    text: "Add set",
    attrs: { type: "button", "data-add-set": "", "aria-label": `Add a set of ${name}` }
  });
  addButton.disabled = setList.length >= MAX_SETS;

  const details = createElement("details", {
    className: "log-sets",
    children: [
      createElement("summary", { text: "Log each set — warm-up, drop, failure, RPE" }),
      createElement("ol", { className: "log-set-list", children: setList.map((set, index) => createSetRow(set, index, name, unit)) }),
      addButton
    ]
  });
  details.open = setList.length > 0;
  return details;
}

// The exercise name goes into every accessible name so a screen-reader user
// navigating the form controls knows which exercise they are updating.
function createLogControls({ name, entry, unit, lines = [] }) {
  const checkbox = createElement("input", {
    className: "log-check",
    attrs: { type: "checkbox", "data-log-field": "done", "aria-label": `Mark ${name} complete` }
  });
  checkbox.checked = entry.done;

  // Totals follow from the individual sets once those are logged.
  const derived = Boolean(entry.setList);
  const fields = logFieldsFor(unit).map((spec) => {
    const { field, label, step, counter } = spec;
    const input = createNumberInput(spec, entry[field], unit, {
      "data-log-field": field,
      "aria-label": `${label} performed for ${name}`
    });
    input.disabled = derived;
    // Whole-number fields get counter-style steppers so a set or rep can be
    // added with one tap mid-workout instead of typing into a number field.
    // A <label> may only wrap one labelable control, so counters use a plain
    // wrapper plus a text span; every control already has its own aria-label.
    if (counter) {
      return createElement("div", {
        className: "log-field log-counter",
        children: [
          createElement("span", { className: "log-field-text", text: label }),
          createStepperButton(field, -step, label, name, derived),
          input,
          createStepperButton(field, step, label, name, derived)
        ]
      });
    }
    return createElement("label", { className: "log-field", text: label, children: [input] });
  });

  return createElement("div", {
    className: "exercise-log",
    children: [
      createElement("label", { className: "log-done", text: "Done", children: [checkbox] }),
      createElement("div", { className: "log-fields", children: fields }),
      createSetDetails(name, entry, unit),
      ...lines.map(({ className, text }) => createElement("p", { className, text }))
    ]
  });
}

// Returns { valid, value } for a number input and marks it accordingly.
function readNumberInput(input, field, unit) {
  // A number input exposes unparsable text as an empty value plus badInput,
  // so an empty string alone cannot be trusted to mean "cleared".
  const badInput = Boolean(input.validity && input.validity.badInput);
  const result = badInput ? { valid: false, value: null } : validateLogValue(field, input.value, unit);
  input.classList.toggle("is-invalid", !result.valid);
  input.setAttribute("aria-invalid", result.valid ? "false" : "true");
  return result;
}

// The rows to start from when switching an exercise to set-by-set logging:
// whatever its totals already say.
function setsFromTotals({ sets, reps, weight }) {
  return Array.from({ length: Math.max(1, sets) }, () => ({ type: "working", reps, weight, rpe: null }));
}

// Wires the controls of every card inside `container`. A card is the closest
// element with data-exercise-key. The page supplies:
//   unit                    "kg" or "lb"
//   getEntry(card)          the logged entry behind a card
//   applyPatch(card, patch) stores a change; false means persistence failed
//   createControls(card)    a fresh .exercise-log element
function bindLogControls(container, { unit, getEntry, applyPatch, createControls }) {
  const cardFor = (element) => element.closest("[data-exercise-key]");
  const setsOf = (card) => getEntry(card).setList || [];
  const getUnit = () => typeof unit === "function" ? unit() : unit;

  function replaceSets(card, setList) {
    if (applyPatch(card, { setList }) === false) return null;
    const controls = createControls(card);
    controls.querySelector(".log-sets").open = true;
    card.querySelector(".exercise-log").replaceWith(controls);
    return controls;
  }

  // Delegated so the controls survive re-renders of the cards.
  container.addEventListener("change", (event) => {
    const control = event.target.closest("[data-log-field]");
    if (!control) return;

    const field = control.dataset.logField;
    if (field === "done") {
      applyPatch(cardFor(control), { done: control.checked });
      return;
    }
    const { valid, value } = readNumberInput(control, field, getUnit());
    if (valid) applyPatch(cardFor(control), { [field]: value });
  });

  container.addEventListener("change", (event) => {
    const control = event.target.closest("[data-set-field]");
    if (!control) return;

    const field = control.dataset.setField;
    const { valid, value } = field === "type" ? { valid: true, value: control.value } : readNumberInput(control, field, getUnit());
    if (!valid) return;

    const card = cardFor(control);
    const index = Number(control.closest("[data-set-index]").dataset.setIndex);
    if (applyPatch(card, { setList: setsOf(card).map((set, position) => (position === index ? { ...set, [field]: value } : set)) }) === false) return;

    // Update the totals in place: rebuilding the rows would drop the focus of
    // someone tabbing from one field to the next.
    const entry = getEntry(card);
    for (const input of card.querySelectorAll(".log-fields [data-log-field]")) {
      input.value = displayValue(input.dataset.logField, entry[input.dataset.logField], getUnit());
    }
  });

  container.addEventListener("click", (event) => {
    const add = event.target.closest("[data-add-set]");
    if (!add) return;

    const card = cardFor(add);
    const setList = setsOf(card);
    const next = setList.length > 0 ? [...setList, { ...setList[setList.length - 1], rpe: null }] : setsFromTotals(getEntry(card));
    const controls = replaceSets(card, next);
    if (!controls) return;
    const rows = controls.querySelectorAll(".log-set");
    rows[setList.length].querySelector("[data-set-field='reps']").focus();
  });

  container.addEventListener("click", (event) => {
    const remove = event.target.closest("[data-remove-set]");
    if (!remove) return;

    const card = cardFor(remove);
    const index = Number(remove.closest("[data-set-index]").dataset.setIndex);
    const controls = replaceSets(card, setsOf(card).filter((_set, position) => position !== index));
    if (!controls) return;
    controls.querySelector("[data-add-set]").focus();
  });

  container.addEventListener("click", (event) => {
    const stepper = event.target.closest("[data-step-delta]");
    if (!stepper) return;

    const field = stepper.dataset.stepField;
    const spec = logFieldsFor(getUnit()).find((candidate) => candidate.field === field);
    const input = stepper.closest(".log-field").querySelector(".log-input");
    const current = toNumber(input.value);
    const next = Math.min(spec.max, Math.max(spec.min, (current === null ? 0 : current) + Number(stepper.dataset.stepDelta)));

    input.value = String(next);
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

const LogUi = { createLogControls, bindLogControls };

/* istanbul ignore next */
if (typeof window !== "undefined") {
  window.LogUi = LogUi;
}

/* istanbul ignore next */
if (typeof module !== "undefined") {
  module.exports = LogUi;
}
})();
