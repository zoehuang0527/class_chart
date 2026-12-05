export const ROWS = 6;
export const COLUMNS = 6;
export const SEAT_COUNT = ROWS * COLUMNS;
export const STUDENT_LIMIT = 200;
const LEGACY_COLUMNS = 5;
const INITIAL_STUDENTS = 30;

export function createChart() {
  const ids = Array.from({ length: INITIAL_STUDENTS }, (_, index) => `student-${index + 1}`);
  return expandChart({
    students: Object.fromEntries(ids.map((id, index) => [id, {
      number: index + 1,
      name: `學生 ${String(index + 1).padStart(2, "0")}`
    }])),
    seats: ids
  });
}

export function expandChart(chart) {
  if (chart.seats.length !== ROWS * LEGACY_COLUMNS) return chart;
  const seats = Array.from({ length: ROWS }, (_, row) => {
    const start = row * LEGACY_COLUMNS;
    return [...chart.seats.slice(start, start + LEGACY_COLUMNS), null];
  }).flat();
  return { ...chart, seats };
}

export function changeChart(chart, action) {
  const students = { ...chart.students };
  const seats = [...expandChart(chart).seats];
  const { type, id, name, target } = action;

  if (type === "add") {
    if (Object.keys(students).length >= STUDENT_LIMIT) throw new Error("名單已達人數上限。");
    const used = new Set(Object.values(students).map(student => student.number));
    let number = 1;
    while (used.has(number)) number += 1;
    students[id] = { name, number };
    const openSeat = seats.indexOf(null);
    if (openSeat >= 0) seats[openSeat] = id;
    return { students, seats };
  }

  if (!Object.hasOwn(students, id)) throw new Error("這位學生已從名單移除。");
  const from = seats.indexOf(id);
  switch (type) {
    case "rename":
      students[id] = { ...students[id], name };
      break;
    case "remove":
      delete students[id];
      if (from >= 0) seats[from] = null;
      break;
    case "move":
      if (from === target) break;
      if (from >= 0) seats[from] = seats[target] ?? null;
      if (target >= 0) seats[target] = id;
      break;
  }
  return { students, seats };
}
