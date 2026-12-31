// Program editor on the workout page: swap, add, remove, reorder and adjust the
// exercises of the selected day, and manage custom exercises.
//
// Loaded as a plain <script> after program.js; publishes `window.ProgramEditor`.

// Wrapped in an IIFE: these files are loaded as plain <script> tags, which share
// one global scope, so top-level declarations would otherwise collide.
(function () {

/* istanbul ignore next -- browser global in the page, require() under Jest */
const { createElement } = (typeof window !== "undefined" && window.WorkoutCommon) || require("./common.js");

/* istanbul ignore next -- browser global in the page, require() under Jest */
const Program = (typeof window !== "undefined" && window.WorkoutProgram) || require("./program.js");

const { MUSCLES, EQUIPMENT, GROUPS, LIMITS } = Program;

function createOptions(options) {
  return options.map(({ value, text }) => createElement("option", { text, attrs: { value } }));
}

function createSelect(attrs, options, value) {
  const select = createElement("select", { className: "log-select", attrs, children: createOptions(options) });
  select.value = value;
  return select;
}

function createField(label, control) {
  return createElement("label", { className: "log-field", text: label, children: [control] });
}

function createButton(text, attrs, className = "button secondary") {
  return createElement("button", { className, text, attrs: { type: "button", ...attrs } });
}

function numberAttrs({ min, max }) {
  return { type: "number", min: String(min), max: String(max), step: "1", inputmode: "numeric" };
}

function exerciseOptions(exercises) {
  return exercises.map(({ id, name, equipment }) => ({ value: id, text: `${name} (${equipment})` }));
}

// A picker listing likely substitutes for `muscle` ahead of everything else.
function createPicker(program, dayId, filters, attrs) {
  const { suggested, others } = Program.exerciseChoices(program, dayId, filters);
  const groups = [
    { label: "Same muscle group", exercises: suggested },
    { label: "Other exercises", exercises: others }
  ].filter(({ exercises }) => exercises.length > 0);

  const select = createElement("select", {
    className: "log-select",
    attrs,
    children: groups.map(({ label, exercises }) =>
      createElement("optgroup", { attrs: { label }, children: createOptions(exerciseOptions(exercises)) })
    )
  });
  select.disabled = groups.length === 0;
  return select;
}

// `getProgram`/`setProgram` own the state; `getDay` is the resolved day being
// shown. setProgram re-renders the plan and returns whether it could be saved.
function mountProgramEditor(root, { getProgram, setProgram, getDay }) {
  let equipment = "";

  const heading = createElement("h3");
  const list = createElement("ol", { className: "editor-list" });
  const status = createElement("p", { className: "timer-status", attrs: { role: "status" } });

  const equipmentFilter = createSelect(
    { "data-editor-equipment": "" },
    [{ value: "", text: "Any" }, ...EQUIPMENT.map((item) => ({ value: item, text: item }))],
    ""
  );
  const addRow = createElement("div", { className: "editor-row" });

  const customForm = createElement("form", {
    className: "editor-row",
    attrs: { "data-custom-form": "" },
    children: [
      createField("Name", createElement("input", { className: "editor-text", attrs: { name: "name", type: "text", required: "", maxlength: String(LIMITS.name) } })),
      createField("Muscle group", createSelect({ name: "muscle" }, MUSCLES.map((item) => ({ value: item, text: item })), MUSCLES[0])),
      createField("Equipment", createSelect({ name: "equipment" }, EQUIPMENT.map((item) => ({ value: item, text: item })), EQUIPMENT[0])),
      createField("Sets", createElement("input", { className: "log-input", attrs: { name: "rounds", value: "3", ...numberAttrs(LIMITS.rounds) } })),
      createField("Target", createElement("input", { className: "editor-text", attrs: { name: "target", type: "text", value: "8–12 Reps", maxlength: String(LIMITS.target) } })),
      createField("Rest (s)", createElement("input", { className: "log-input", attrs: { name: "restSeconds", value: "90", ...numberAttrs(LIMITS.restSeconds) } })),
      createField("Notes", createElement("input", { className: "editor-text", attrs: { name: "notes", type: "text", maxlength: String(LIMITS.notes) } })),
      createElement("button", { className: "button", text: "Create and add", attrs: { type: "submit" } })
    ]
  });
  const customList = createElement("ul", { className: "editor-list" });

  root.append(
    heading,
    createField("Equipment available", equipmentFilter),
    list,
    addRow,
    createElement("details", {
      children: [createElement("summary", { text: "Custom exercises" }), customForm, customList]
    }),
    createButton("Restore original program", { "data-restore-program": "" }, "button danger"),
    status
  );

  function createItem(program, day, item, index) {
    const exercise = Program.findExercise(program, item.id);
    const input = (field, attrs, className) => {
      const element = createElement("input", { className, attrs: { "data-item-field": field, ...attrs } });
      element.value = String(item[field]);
      return element;
    };
    const { name } = exercise;
    const picker = createPicker(program, day.id, { muscle: exercise.muscle, equipment }, {
      "data-swap-choice": "",
      "aria-label": `Replacement for ${name}`
    });
    const swap = createButton("Swap", { "data-action": "swap", "aria-label": `Swap ${name}` });
    const up = createButton("↑", { "data-action": "up", "aria-label": `Move ${name} up` });
    const down = createButton("↓", { "data-action": "down", "aria-label": `Move ${name} down` });
    swap.disabled = picker.disabled;
    up.disabled = index === 0;
    down.disabled = index === day.exercises.length - 1;

    return createElement("li", {
      className: "editor-item",
      attrs: { "data-item-id": item.id },
      children: [
        createElement("strong", { text: name }),
        createElement("div", {
          className: "editor-row",
          children: [
            createField("Sets", input("rounds", { ...numberAttrs(LIMITS.rounds), "aria-label": `Planned sets of ${name}` }, "log-input")),
            createField("Target", input("target", { type: "text", maxlength: String(LIMITS.target), "aria-label": `Target for ${name}` }, "editor-text")),
            createField("Rest (s)", input("restSeconds", { ...numberAttrs(LIMITS.restSeconds), "aria-label": `Rest seconds for ${name}` }, "log-input")),
            createField("Superset / circuit", createSelect(
              { "data-item-field": "group", "aria-label": `Superset or circuit for ${name}` },
              [{ value: "", text: "None" }, ...GROUPS.map((group) => ({ value: group, text: group }))],
              item.group
            ))
          ]
        }),
        createElement("div", {
          className: "editor-row",
          children: [picker, swap, up, down, createButton("Remove", { "data-action": "remove", "aria-label": `Remove ${name}` }, "button danger")]
        })
      ]
    });
  }

  function render() {
    const program = getProgram();
    const day = getDay();
    heading.textContent = day.title;
    list.replaceChildren(...Program.dayItems(program, day.id).map((item, index) => createItem(program, day, item, index)));

    const picker = createPicker(program, day.id, { equipment }, { "data-add-choice": "", "aria-label": "Exercise to add" });
    const add = createButton("Add exercise", { "data-add-exercise": "" }, "button");
    add.disabled = picker.disabled;
    addRow.replaceChildren(picker, add);

    customList.replaceChildren(...program.customExercises.map(({ id, name }) =>
      createElement("li", {
        className: "editor-row",
        children: [
          createElement("span", { text: name }),
          createButton("Delete", { "data-delete-custom": id, "aria-label": `Delete custom exercise ${name}` }, "button danger")
        ]
      })
    ));
  }

  function commit(program, message) {
    const saved = setProgram(program);
    status.textContent = saved ? message : "Could not save the program in this browser.";
    status.className = `timer-status${saved ? " done" : " error"}`;
    return saved;
  }

  // For structural changes, whose controls have to be rebuilt. Focus would be
  // lost with the removed button, so it moves to the editor's heading.
  function commitAndRender(program, message) {
    if (!commit(program, message)) return false;
    render();
    heading.tabIndex = -1;
    heading.focus();
    return true;
  }

  equipmentFilter.addEventListener("change", () => {
    equipment = equipmentFilter.value;
    render();
  });

  list.addEventListener("change", (event) => {
    const control = event.target.closest("[data-item-field]");
    if (!control) return;
    const field = control.dataset.itemField;
    const { itemId } = control.closest("[data-item-id]").dataset;
    const dayId = getDay().id;
    const program = Program.updateExercise(getProgram(), dayId, itemId, { [field]: control.value });
    const saved = commit(program, "Saved.");
    // Show what was stored: out-of-range values fall back to the default.
    const committedProgram = saved ? program : getProgram();
    control.value = String(Program.dayItems(committedProgram, dayId).find(({ id }) => id === itemId)[field]);
  });

  const actions = {
    swap: (program, dayId, id, item) => Program.swapExercise(program, dayId, id, item.querySelector("[data-swap-choice]").value),
    up: (program, dayId, id) => Program.moveExercise(program, dayId, id, -1),
    down: (program, dayId, id) => Program.moveExercise(program, dayId, id, 1),
    remove: (program, dayId, id) => Program.removeExercise(program, dayId, id)
  };

  root.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const { action, deleteCustom } = button.dataset;
    const program = getProgram();

    if (action) {
      const item = button.closest("[data-item-id]");
      commitAndRender(actions[action](program, getDay().id, item.dataset.itemId, item), "Program updated.");
    } else if (button.matches("[data-add-exercise]")) {
      commitAndRender(Program.addExercise(program, getDay().id, addRow.querySelector("select").value), "Exercise added.");
    } else if (deleteCustom) {
      if (!window.confirm("Delete this custom exercise and remove it from every day? Logged history is kept.")) return;
      commitAndRender(Program.deleteCustomExercise(program, deleteCustom), "Custom exercise deleted.");
    } else if (button.matches("[data-restore-program]")) {
      if (!window.confirm("Restore the original 7-day program? Your changes to every day are discarded; custom exercises and history are kept.")) return;
      commitAndRender(Program.restoreProgram(program), "Original program restored.");
    }
  });

  customForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const fields = {};
    for (const { name, value } of customForm.elements) {
      if (name) fields[name] = value;
    }
    try {
      const { program, exercise } = Program.createCustomExercise(getProgram(), fields);
      if (commitAndRender(Program.addExercise(program, getDay().id, exercise.id), `${exercise.name} added.`)) {
        customForm.reset();
      }
    } catch (error) {
      status.textContent = error.message;
      status.className = "timer-status error";
    }
  });

  return { render };
}

const ProgramEditor = { mountProgramEditor };

/* istanbul ignore next */
if (typeof window !== "undefined") {
  window.ProgramEditor = ProgramEditor;
}

/* istanbul ignore next */
if (typeof module !== "undefined") {
  module.exports = ProgramEditor;
}
})();
