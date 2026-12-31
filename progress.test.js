"use strict";

const fs = require("fs");
const path = require("path");
const { getLocalDateKey, shiftDateKey } = require("./common.js");

const html = fs.readFileSync(path.join(__dirname, "progress.html"), "utf8");
const domBody = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i)[1];

const today = getLocalDateKey();
const ago = (days) => shiftDateKey(today, -days);
const byId = (id) => document.getElementById(id);
const fire = (element, type, init = {}) => element.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), init));
const stored = (key) => JSON.parse(localStorage.getItem(key));
const session = (entries, dayId = "wed") => ({ dayId, entries });
const squat = (weight, reps = 10) => ({ "goblet-squats": { done: true, sets: 3, reps, weight } });

// Earlier copies of the page keep listening to window; collect the listeners
// so each test only talks to its own.
let listeners = [];
function load(data = {}, hash = "") {
  for (const [type, listener] of listeners) window.removeEventListener(type, listener);
  listeners = [];
  jest.resetModules();
  localStorage.clear();
  for (const [key, value] of Object.entries(data)) localStorage.setItem(key, JSON.stringify(value));
  document.body.innerHTML = domBody;
  window.location.hash = hash;
  const add = window.addEventListener.bind(window);
  jest.spyOn(window, "addEventListener").mockImplementation((type, listener) => {
    listeners.push([type, listener]);
    add(type, listener);
  });
  require("./progress.js");
}

function setValue(element, value) {
  element.value = value;
  fire(element, "change");
}

describe("progress.js", () => {
  beforeEach(() => {
    window.HTMLElement.prototype.scrollIntoView = jest.fn();
    window.confirm = jest.fn(() => true);
  });
  afterEach(() => jest.restoreAllMocks());

  test("starts empty, on today", () => {
    load();
    expect(byId("chart-empty").hidden).toBe(false);
    expect(byId("chart-panel").hidden).toBe(true);
    expect(byId("session-heading").textContent).toBe(`Session of ${today}`);
    expect(byId("delete-session").disabled).toBe(true);
    expect(byId("body-list").children).toHaveLength(0);
  });

  test("charts an exercise, with records and a table, in the chosen metric", () => {
    load({ workoutLog: { [ago(7)]: session(squat(50)), [ago(1)]: session({ ...squat(60), plank: { done: true, sets: null, reps: 5, weight: null } }) } });
    expect([...byId("chart-exercise").options].map(({ text }) => text)).toEqual(["Goblet Squats", "Plank"]);
    expect(byId("record-list").textContent).toContain(`Estimated 1RM: 80 kg on ${ago(1)}`);
    expect(document.querySelectorAll("#exercise-chart circle")).toHaveLength(2);
    expect(document.querySelector("#exercise-chart svg").getAttribute("aria-label")).toContain(`66.67 kg on ${ago(7)} to 80 kg on ${ago(1)}`);
    expect(document.querySelector("#exercise-chart tbody tr").textContent).toBe(`${ago(1)}80 kg`);

    setValue(byId("chart-metric"), "reps");
    expect(document.querySelector("#exercise-chart h3").textContent).toBe("Total reps");
    expect(document.querySelectorAll("#exercise-chart .chart-grid")).toHaveLength(1);

    setValue(byId("chart-exercise"), "plank");
    expect([...byId("chart-metric").options].map(({ value }) => value)).toEqual(["reps"]);
    expect(document.querySelectorAll("#exercise-chart circle")).toHaveLength(1);
  });

  test("editing a past session from its link updates records, chart and storage", () => {
    load({ workoutLog: { [ago(40)]: session(squat(500)) } }, `#${ago(40)}`);
    expect(byId("session-heading").textContent).toContain(ago(40));
    expect(document.querySelector(`[data-date="${ago(40)}"]`).getAttribute("aria-pressed")).toBe("true");
    setValue(document.querySelector("#session-cards [data-log-field=weight]"), "50");
    expect(byId("record-list").textContent).toContain("Heaviest weight: 50 kg");
    expect(stored("workoutLog")[ago(40)]).toEqual(session(squat(50)));

    document.querySelector("#session-cards [data-add-set]").click();
    expect(document.querySelectorAll("#session-cards .log-set")).toHaveLength(3);
  });

  test("ignores links that are not a date and follows new ones", () => {
    load({}, "#2026-02-31");
    expect(byId("session-heading").textContent).toContain(today);
    window.location.hash = "#nope";
    fire(window, "hashchange");
    expect(byId("session-heading").textContent).toContain(today);
    window.location.hash = "#2026-02-03";
    fire(window, "hashchange");
    expect(byId("session-heading").textContent).toContain("2026-02-03");
  });

  test("the calendar changes month, disables empty future days and selects a day", () => {
    load();
    const label = byId("calendar-month").textContent;
    byId("next-month").click();
    expect(byId("calendar-month").textContent).not.toBe(label);
    expect([...document.querySelectorAll(".calendar-day")].every(({ disabled }) => disabled)).toBe(true);
    byId("previous-month").click();
    byId("previous-month").click();
    fire(byId("calendar-body"), "click");
    const button = document.querySelector(".calendar-day");
    const { date } = button.dataset;
    button.click();
    expect(byId("session-heading").textContent).toContain(date);
    expect(document.activeElement).toBe(byId("session-heading"));
  });

  test("an exercise can be added to an empty day and removed again", () => {
    load({}, "#2026-02-03");
    setValue(byId("session-exercise"), "plank");
    byId("add-session-exercise").click();
    expect(stored("workoutLog")).toBeNull();
    expect([...byId("session-exercise").options].map(({ value }) => value)).not.toContain("plank");
    const check = document.querySelector("#session-cards .log-check");
    expect(document.activeElement).toBe(check);
    check.checked = true;
    fire(check, "change");
    expect(stored("workoutLog")["2026-02-03"]).toMatchObject({ dayId: "tue", entries: { plank: { done: true } } });
    expect(byId("delete-session").disabled).toBe(false);

    window.confirm.mockReturnValueOnce(false);
    document.querySelector("[data-remove-entry]").click();
    expect(document.querySelectorAll(".session-card")).toHaveLength(1);
    document.querySelector("[data-remove-entry]").click();
    expect(document.querySelectorAll(".session-card")).toHaveLength(0);
    expect(stored("workoutLog")).toEqual({});
  });

  test("deleting a session asks first", () => {
    load({ workoutLog: { [today]: session(squat(50)) } });
    window.confirm.mockReturnValueOnce(false);
    byId("delete-session").click();
    expect(stored("workoutLog")).not.toEqual({});
    byId("delete-session").click();
    expect(stored("workoutLog")).toEqual({});
    expect(byId("session-status").textContent).toBe("Session deleted.");
  });

  test("a failed correction restores the stored session and reports an error", () => {
    load({ workoutLog: { [today]: session(squat(50)) } });
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    const weight = document.querySelector("#session-cards [data-log-field=weight]");
    weight.value = "60";
    fire(weight, "change");
    expect(stored("workoutLog")[today]).toEqual(session(squat(50)));
    expect(document.querySelector("#session-cards [data-log-field=weight]").value).toBe("50");
    expect(byId("record-list").textContent).toContain("Heaviest weight: 50 kg");
    expect(byId("session-status").textContent).toContain("Could not save");
    expect(byId("session-status").className).toContain("error");
  });

  test("a failed set addition restores the stored set list without throwing", () => {
    const setList = [
      { type: "working", reps: 8, weight: 50, rpe: null },
      { type: "working", reps: 8, weight: 50, rpe: null }
    ];
    load({ workoutLog: { [today]: session({ "goblet-squats": { done: true, setList } }) } });
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    document.querySelector("#session-cards [data-add-set]").click();
    expect(stored("workoutLog")[today].entries["goblet-squats"].setList).toEqual(setList);
    expect(document.querySelectorAll("#session-cards .log-set")).toHaveLength(2);
    expect(byId("session-status").textContent).toContain("Could not save");
  });

  test("a failed set removal restores the stored set list without throwing", () => {
    const setList = [
      { type: "working", reps: 8, weight: 50, rpe: null },
      { type: "working", reps: 8, weight: 50, rpe: null }
    ];
    load({ workoutLog: { [today]: session({ "goblet-squats": { done: true, setList } }) } });
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    document.querySelectorAll("#session-cards [data-remove-set]")[1].click();
    expect(stored("workoutLog")[today].entries["goblet-squats"].setList).toEqual(setList);
    expect(document.querySelectorAll("#session-cards .log-set")).toHaveLength(2);
    expect(byId("session-status").textContent).toContain("Could not save");
  });

  test("a failed set field correction restores the stored value", () => {
    const setList = [{ type: "working", reps: 8, weight: 50, rpe: null }];
    load({ workoutLog: { [today]: session({ "goblet-squats": { done: true, setList } }) } });
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    setValue(document.querySelector("#session-cards [data-set-field=reps]"), "10");
    expect(stored("workoutLog")[today].entries["goblet-squats"].setList).toEqual(setList);
    expect(document.querySelector("#session-cards [data-set-field=reps]").value).toBe("8");
    expect(byId("session-status").textContent).toContain("Could not save");
  });

  test("a failed exercise removal restores the card instead of reporting success", () => {
    load({ workoutLog: { [today]: session(squat(50)) } });
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    document.querySelector("[data-remove-entry]").click();
    expect(stored("workoutLog")[today]).toEqual(session(squat(50)));
    expect(document.querySelectorAll(".session-card")).toHaveLength(1);
    expect(byId("session-status").textContent).toContain("Could not save");
    expect(byId("session-status").className).toContain("error");
  });

  test("a failed session deletion restores the session instead of reporting success", () => {
    load({ workoutLog: { [today]: session(squat(50)) } });
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    byId("delete-session").click();
    expect(stored("workoutLog")[today]).toEqual(session(squat(50)));
    expect(document.querySelectorAll(".session-card")).toHaveLength(1);
    expect(byId("session-status").textContent).toContain("Could not save");
    expect(byId("session-status").className).toContain("error");
  });

  test("measurements are saved in kilograms, merged per day and deletable", () => {
    load({ units: "lb" });
    byId("body-weight").value = "200";
    fire(byId("body-form"), "submit");
    expect(stored("bodyMeasurements")).toEqual({ [today]: { weight: 90.718, bodyFat: null } });
    byId("body-fat").value = "20";
    fire(byId("body-form"), "submit");
    expect(stored("bodyMeasurements")).toEqual({ [today]: { weight: 90.718, bodyFat: 20 } });
    expect(byId("body-list").textContent).toContain("200 lb · 20% body fat");
    expect(byId("weight-chart").querySelector("h3").textContent).toBe("Body weight (lb)");

    fire(byId("body-form"), "submit");
    expect(byId("body-status").textContent).toContain("Enter a weight");

    fire(byId("body-list"), "click");
    document.querySelector("[data-delete-measurement]").click();
    expect(stored("bodyMeasurements")).toEqual({});
  });

  test("a measurement without weight is listed, and a failed save is reported", () => {
    load({ bodyMeasurements: { [ago(1)]: { weight: null, bodyFat: 21 } } });
    expect(byId("body-list").textContent).toContain(`${ago(1)} · 21% body fat`);
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    byId("body-weight").value = "80";
    fire(byId("body-form"), "submit");
    expect(byId("body-status").textContent).toContain("Could not save");
  });

  test("a failed measurement addition stays out of the charts and later saves", () => {
    load();
    const save = jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    byId("body-weight").value = "80";
    fire(byId("body-form"), "submit");
    expect(stored("bodyMeasurements")).toBeNull();
    expect(byId("body-list").children).toHaveLength(0);
    expect(byId("weight-chart").children).toHaveLength(0);
    expect(byId("body-status").className).toContain("error");

    save.mockRestore();
    byId("body-fat").value = "25";
    fire(byId("body-form"), "submit");
    expect(stored("bodyMeasurements")[today]).toEqual({ weight: null, bodyFat: 25 });
    expect(byId("weight-chart").children).toHaveLength(0);
  });

  test("a failed measurement correction retains the previous value for later merges", () => {
    const measurements = { [today]: { weight: 70, bodyFat: 20 } };
    load({ bodyMeasurements: measurements });
    const save = jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    byId("body-weight").value = "80";
    fire(byId("body-form"), "submit");
    expect(stored("bodyMeasurements")).toEqual(measurements);
    expect(byId("body-list").textContent).toContain("70 kg · 20% body fat");
    expect(byId("weight-chart").querySelector("svg").getAttribute("aria-label")).toContain("70 kg");

    save.mockRestore();
    byId("body-fat").value = "25";
    fire(byId("body-form"), "submit");
    expect(stored("bodyMeasurements")[today]).toEqual({ weight: 70, bodyFat: 25 });
  });

  test("a failed measurement deletion stays visible and survives a later save", () => {
    const measurements = { [ago(1)]: { weight: 70, bodyFat: 20 } };
    load({ bodyMeasurements: measurements });
    const save = jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    document.querySelector("[data-delete-measurement]").click();
    expect(stored("bodyMeasurements")).toEqual(measurements);
    expect(byId("body-list").textContent).toContain(`${ago(1)} · 70 kg · 20% body fat`);
    expect(byId("weight-chart").querySelector("svg").getAttribute("aria-label")).toContain("70 kg");
    expect(byId("body-status").textContent).toBe("Could not save in this browser.");
    expect(byId("body-status").className).toContain("error");

    save.mockRestore();
    byId("body-weight").value = "75";
    fire(byId("body-form"), "submit");
    expect(stored("bodyMeasurements")).toEqual({
      ...measurements,
      [today]: { weight: 75, bodyFat: null }
    });
  });

  test("reloads measurements from storage events before later edits", () => {
    load({ bodyMeasurements: { [today]: { weight: 70, bodyFat: 20 } } });
    localStorage.setItem("bodyMeasurements", JSON.stringify({ [today]: { weight: 80, bodyFat: 25 } }));
    fire(window, "storage", { key: "bodyMeasurements" });
    expect(byId("body-list").textContent).toContain("80 kg · 25% body fat");
    expect(byId("weight-chart").querySelector("svg").getAttribute("aria-label")).toContain("80 kg");

    byId("body-fat").value = "30";
    fire(byId("body-form"), "submit");
    expect(stored("bodyMeasurements")[today]).toEqual({ weight: 80, bodyFat: 30 });
  });

  test("a storage clear event reloads both the log and measurements", () => {
    const custom = {
      id: "custom-cleared",
      name: "Cleared Cross Tab Lift",
      muscle: "chest",
      equipment: "other",
      target: "8 Reps",
      rounds: 3,
      restSeconds: 90,
      custom: true
    };
    load({
      workoutLog: { [today]: session(squat(50)) },
      bodyMeasurements: { [today]: { weight: 80, bodyFat: 25 } },
      units: "lb",
      program: { days: {}, customExercises: [custom], retiredCustomExerciseIds: [] }
    });
    localStorage.clear();
    fire(window, "storage", { key: null });
    expect(byId("chart-panel").hidden).toBe(true);
    expect(document.querySelectorAll(".session-card")).toHaveLength(0);
    expect(byId("body-list").children).toHaveLength(0);
    expect(byId("weight-chart").children).toHaveLength(0);
    expect([...byId("session-exercise").options].map(({ text }) => text)).not.toContain("Cleared Cross Tab Lift");
    expect(document.querySelector("[data-unit]").textContent).toBe("kg");
    expect(byId("body-weight").min).toBe("1");
    expect(byId("body-weight").max).toBe("500");
  });

  test("reminders are offered as a calendar file and need a time", async () => {
    load();
    URL.createObjectURL = jest.fn(() => "blob:x");
    URL.revokeObjectURL = jest.fn();
    jest.spyOn(window.HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    byId("reminder-time").value = "";
    byId("download-reminders").click();
    expect(byId("reminder-status").textContent).toContain("Choose a time");
    byId("reminder-time").value = "07:00";
    byId("download-reminders").click();
    await new Promise((resolve) => setTimeout(resolve));
    expect(byId("reminder-status").textContent).toContain("workout-reminders.ics");
  });

  test("picks up what another tab logged", () => {
    load();
    localStorage.setItem("workoutLog", JSON.stringify({ [today]: session(squat(50)) }));
    fire(window, "storage", { key: "other" });
    expect(byId("chart-panel").hidden).toBe(true);
    fire(window, "storage", { key: "workoutLog" });
    expect(byId("chart-panel").hidden).toBe(false);
    expect(document.querySelectorAll(".session-card")).toHaveLength(1);
  });

  test("keeps the empty session exercise picker unavailable", () => {
    const Program = require("./program.js");
    const entries = Object.fromEntries(Program.libraryFor(Program.loadProgram()).map(({ id }) => [id, { done: true, sets: 1, reps: 1, weight: null }]));
    load({ workoutLog: { [today]: session(entries) } });
    expect([...byId("session-exercise").options]).toHaveLength(0);
    expect(byId("add-session-exercise").disabled).toBe(true);
    byId("add-session-exercise").click();
    fire(byId("add-session-exercise"), "click");
    expect(document.querySelectorAll(".session-card")).toHaveLength(Object.keys(entries).length);
    expect(stored("workoutLog")[today].entries[""]).toBeUndefined();
  });

  test("picks up program and unit changes from another tab", () => {
    load({ workoutLog: { [today]: session(squat(50)) } });
    byId("body-weight").value = "200";
    localStorage.setItem("units", JSON.stringify("lb"));
    fire(window, "storage", { key: "units" });
    expect(document.querySelector("#session-cards [data-log-field=weight]").value).toBe("110.2");
    expect(document.querySelector("[data-unit]").textContent).toBe("lb");
    expect(byId("body-weight").min).toBe("2.2");
    expect(byId("body-weight").max).toBe("1102.3");
    expect(byId("body-weight").value).toBe("440.9");

    const increase = document.querySelector("#session-cards [data-step-field=reps][data-step-delta='1']");
    increase.click();
    expect(document.querySelector("#session-cards [data-log-field=reps]").value).toBe("11");
    expect(stored("workoutLog")[today].entries["goblet-squats"].reps).toBe(11);

    const custom = {
      id: "custom-test",
      name: "Cross Tab Lift",
      muscle: "chest",
      equipment: "other",
      target: "8 Reps",
      rounds: 3,
      restSeconds: 90,
      custom: true
    };
    localStorage.setItem("program", JSON.stringify({ days: {}, customExercises: [custom], retiredCustomExerciseIds: [] }));
    fire(window, "storage", { key: "program" });
    expect([...byId("session-exercise").options].map(({ text }) => text)).toContain("Cross Tab Lift");
  });

  test("derived set totals and set inputs use a cross-tab unit change", () => {
    const setList = [{ type: "working", reps: 8, weight: 50, rpe: null }];
    load({ workoutLog: { [today]: session({ "goblet-squats": { done: true, setList } }) } });

    localStorage.setItem("units", JSON.stringify("lb"));
    fire(window, "storage", { key: "units" });
    expect(document.querySelector("#session-cards [data-set-field=weight]").value).toBe("110.2");

    setValue(document.querySelector("#session-cards [data-set-field=weight]"), "120");
    expect(document.querySelector("#session-cards [data-log-field=weight]").value).toBe("120");
    expect(stored("workoutLog")[today].entries["goblet-squats"].setList[0].weight).toBeCloseTo(54.431);

    setValue(document.querySelector("#session-cards [data-set-field=weight]"), "2200");
    expect(document.querySelector("#session-cards [data-log-field=weight]").value).toBe("2200");
    expect(stored("workoutLog")[today].entries["goblet-squats"].setList[0].weight).toBeCloseTo(997.903);
  });
});
