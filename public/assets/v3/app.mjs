import {
  COLUMNS, ROWS, SEAT_COUNT, STUDENT_LIMIT, UndoConflictError, createChart, expandChart, prepareChange
} from "./model.mjs";

const get = id => document.getElementById(id);
const seats = get("seats");
seats.style.setProperty("--columns", COLUMNS);
get("dimensions").textContent = `${ROWS} 排 × ${COLUMNS} 欄`;
const roster = get("roster-list");
const search = get("search");
const authButton = get("auth-button");
const dialog = get("student-dialog");
const nameInput = get("student-name");
const undoButton = get("undo-button");
const removeButton = get("remove-button");
const cancelButton = get("cancel-button");
const submitButton = get("submit-button");
const saveError = get("student-save-error");
const demoKey = "class-chart-demo-v1";
const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
let chart = createChart();
let cloud;
let user;
let stopWatching;
let mode = "loading";
let ready = false;
let busy = false;
let selected = null;
let editing = null;
let draftId = null;
let lastChange = null;
let waitingOnly = false;
let drag;
let suppressClick = false;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(className, text, label) {
  const node = element("button", className, text);
  node.type = "button";
  if (label) node.setAttribute("aria-label", label);
  return node;
}

function notice(text = "", error = false) {
  const node = get("notice");
  node.textContent = text;
  node.hidden = !text;
  node.classList.toggle("error", error);
}

function setStatus(text, connected = false) {
  get("storage-status").textContent = text;
  get("storage-status").classList.toggle("connected", connected);
}

function grip(id) {
  const handle = element("span", "grip drag-handle");
  handle.dataset.student = id;
  handle.setAttribute("aria-hidden", "true");
  return handle;
}

function renderSeats() {
  seats.replaceChildren();
  chart.seats.forEach((id, index) => {
    const student = chart.students[id];
    const seat = element("div", student ? "seat filled" : "seat empty");
    seat.dataset.target = index;
    if (selected && selected === id) seat.classList.add("selected");
    const coordinate = `第 ${Math.floor(index / COLUMNS) + 1} 排第 ${index % COLUMNS + 1} 欄`;
    const main = button("seat-button", undefined, `${coordinate}，${student?.name ?? "空位"}`);
    if (student) {
      main.dataset.student = id;
      main.title = student.name;
      main.setAttribute("aria-pressed", String(selected === id));
      main.append(
        element("span", "seat-number", String(student.number).padStart(2, "0")),
        element("span", "seat-name", student.name)
      );
      seat.append(main, grip(id));
    } else {
      main.append(element("span", "empty-sign", "+"), element("span", "seat-name", "空位"));
      seat.append(main);
    }
    main.disabled = !ready || busy;
    seats.append(seat);
  });
}

function renderRoster() {
  const students = Object.entries(chart.students).sort(([, a], [, b]) => a.number - b.number);
  const taken = new Set(chart.seats.filter(Boolean));
  const query = search.value.trim().toLocaleLowerCase();
  roster.replaceChildren();
  get("roster-count").textContent = `共 ${students.length} 位學生`;
  get("occupied-count").textContent = taken.size;
  get("empty-count").textContent = SEAT_COUNT - taken.size;
  get("waiting-count").textContent = students.length - taken.size;
  get("add-button").disabled = !ready || busy || students.length >= STUDENT_LIMIT;
  for (const [id, student] of students) {
    if (waitingOnly && taken.has(id)) continue;
    if (!student.name.toLocaleLowerCase().includes(query) &&
        !String(student.number).padStart(2, "0").includes(query)) continue;
    const row = element("li", "roster-row");
    row.classList.toggle("selected", selected === id);
    const choose = button("roster-name", undefined, `選取 ${student.name}${taken.has(id) ? "" : "，未安排"}`);
    choose.dataset.student = id;
    choose.setAttribute("aria-pressed", String(selected === id));
    choose.disabled = !ready || busy;
    choose.append(
      element("span", "roster-number", String(student.number).padStart(2, "0")),
      element("span", "roster-text", student.name)
    );
    if (!taken.has(id)) choose.append(element("span", "waiting-label", "未入座"));
    const edit = button("edit-button", "編輯", `編輯 ${student.name}`);
    edit.dataset.edit = id;
    edit.disabled = !ready || busy;
    row.append(grip(id), choose, edit);
    roster.append(row);
  }
  if (!roster.children.length) {
    roster.append(element("li", "roster-empty", query ? "找不到符合的學生" : waitingOnly ? "目前無未安排的學生" : "名單目前沒有學生"));
  }
}

function render() {
  undoButton.disabled = !ready || busy || !lastChange;
  renderSeats();
  renderRoster();
}

async function apply(action, showError = message => notice(message, true)) {
  if (busy) return false;
  if (!ready) {
    showError("目前無法儲存，請確認網路連線後再試一次。");
    return false;
  }
  busy = true;
  undoButton.disabled = true;
  const activeUser = user;
  notice();
  try {
    let change;
    if (mode === "cloud") {
      setStatus("儲存中");
      change = await cloud.change(activeUser.uid, action);
      if (user === activeUser) setStatus("已同步", true);
    } else {
      change = prepareChange(chart, action);
      localStorage.setItem(demoKey, JSON.stringify(change.after));
      chart = change.after;
    }
    if (user !== activeUser) return false;
    selected = null;
    lastChange = action.type === "undo" ? null : change;
    return true;
  } catch (error) {
    if (user === activeUser) {
      if (error instanceof UndoConflictError) {
        lastChange = null;
        if (mode === "cloud" && ready) setStatus("已同步", true);
      } else if (mode === "cloud") {
        setStatus("儲存失敗");
      }
      const message = error.name === "QuotaExceededError"
        ? "瀏覽器儲存空間不足，請釋出空間後再試一次。"
        : error.code ? "無法儲存變更，請確認連線後再試一次。" : error.message;
      showError(message);
    }
    return false;
  } finally {
    busy = false;
    render();
  }
}

undoButton.addEventListener("click", async () => {
  if (lastChange && await apply({ type: "undo", history: lastChange })) {
    notice("已復原上一步。");
  }
});

function select(id) {
  selected = selected === id ? null : id;
  get("announcement").textContent = selected ? `已選取 ${chart.students[id].name}，請選擇座位。` : "已取消選取";
  render();
}

async function move(id, target) {
  if (chart.seats.indexOf(id) === target) {
    select(id);
    return;
  }
  const name = chart.students[id]?.name;
  if (name && await apply({ type: "move", id, target })) {
    get("announcement").textContent = `已移動 ${name}`;
  }
}

function onChartClick(event) {
  if (suppressClick || !ready || busy) return;
  const control = event.target.closest("button");
  if (!control) return;
  const seat = control.closest("[data-target]");
  if (seat && selected) {
    move(selected, Number(seat.dataset.target));
  } else if (control.dataset.edit) {
    openDialog(control.dataset.edit);
  } else if (control.dataset.student) {
    select(control.dataset.student);
    const options = seat ? seats : roster;
    options.querySelector(`button[data-student="${CSS.escape(control.dataset.student)}"]`)?.focus({ preventScroll: true });
  }
}

function openDialog(id = null) {
  editing = id;
  draftId = id ?? crypto.randomUUID();
  get("dialog-title").textContent = id ? "編輯學生" : "新增學生";
  removeButton.hidden = !id;
  removeButton.textContent = "移除";
  get("remove-confirmation").hidden = true;
  submitButton.hidden = false;
  nameInput.hidden = false;
  nameInput.labels[0].hidden = false;
  nameInput.value = id ? chart.students[id].name : "";
  nameInput.setCustomValidity("");
  showSaveError();
  dialog.showModal();
  nameInput.focus();
  nameInput.select();
}

function showSaveError(message = "") {
  saveError.textContent = message;
  saveError.hidden = !message;
}

async function saveStudent(action, retryButton) {
  if (busy) return;
  showSaveError();
  nameInput.readOnly = true;
  for (const control of [submitButton, removeButton, cancelButton]) control.disabled = true;
  const saved = await apply(action, showSaveError);
  nameInput.readOnly = false;
  for (const control of [submitButton, removeButton, cancelButton]) control.disabled = false;
  if (saved) dialog.close();
  else if (dialog.open) retryButton.focus();
}

get("add-button").addEventListener("click", () => openDialog());
cancelButton.addEventListener("click", () => dialog.close());
dialog.addEventListener("cancel", event => {
  if (busy) event.preventDefault();
});
get("student-form").addEventListener("submit", async event => {
  event.preventDefault();
  if (nameInput.hidden || busy) return;
  const name = nameInput.value.trim();
  if (!name) {
    nameInput.setCustomValidity("請輸入學生姓名。");
    nameInput.reportValidity();
    return;
  }
  await saveStudent({ type: editing ? "rename" : "add", id: draftId, name }, submitButton);
});
nameInput.addEventListener("input", () => nameInput.setCustomValidity(""));
removeButton.addEventListener("click", async () => {
  const confirmation = get("remove-confirmation");
  if (confirmation.hidden) {
    showSaveError();
    confirmation.textContent = `確定要從名單中移除「${chart.students[editing]?.name ?? ""}」嗎？`;
    confirmation.hidden = false;
    nameInput.hidden = true;
    nameInput.labels[0].hidden = true;
    submitButton.hidden = true;
    removeButton.textContent = "確認移除";
  } else {
    await saveStudent({ type: "remove", id: editing }, removeButton);
  }
});
get("waiting-button").addEventListener("click", event => {
  waitingOnly = !waitingOnly;
  event.currentTarget.setAttribute("aria-pressed", String(waitingOnly));
  renderRoster();
});
search.addEventListener("input", renderRoster);
seats.addEventListener("click", onChartClick);
roster.addEventListener("click", onChartClick);

function startDrag(event) {
  if (!ready || busy || event.button !== 0 || drag) return;
  const source = event.target.closest("[data-student]");
  if (!source || (event.pointerType !== "mouse" && !source.classList.contains("drag-handle"))) return;
  drag = { id: source.dataset.student, pointer: event.pointerId, x: event.clientX, y: event.clientY, root: event.currentTarget };
}

function dragTarget(x, y) {
  return document.elementFromPoint(x, y)?.closest("[data-target], [data-waiting]");
}

function updateDrag(event) {
  if (!drag || drag.pointer !== event.pointerId) return;
  if (!drag.ghost) {
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
    drag.root.setPointerCapture(event.pointerId);
    drag.ghost = element("div", "drag-ghost", chart.students[drag.id]?.name ?? "");
    document.body.append(drag.ghost);
    document.body.classList.add("dragging");
  }
  drag.ghost.style.transform = `translate(${event.clientX + 12}px, ${event.clientY + 12}px)`;
  const target = dragTarget(event.clientX, event.clientY);
  drag.target?.classList.remove("drop-target");
  target?.classList.add("drop-target");
  drag.target = target;
}

function endDrag(event) {
  if (!drag || drag.pointer !== event.pointerId) return;
  const { id, ghost, target } = drag;
  drag = null;
  if (!ghost) return;
  ghost.remove();
  target?.classList.remove("drop-target");
  document.body.classList.remove("dragging");
  suppressClick = true;
  setTimeout(() => { suppressClick = false; }, 0);
  if (event.type !== "pointerup") return;
  const destination = dragTarget(event.clientX, event.clientY);
  if (destination) {
    const index = destination.hasAttribute("data-waiting") ? -1 : Number(destination.dataset.target);
    if (chart.seats.indexOf(id) !== index) move(id, index);
  }
}

seats.addEventListener("pointerdown", startDrag);
roster.addEventListener("pointerdown", startDrag);
window.addEventListener("pointermove", updateDrag);
window.addEventListener("pointerup", endDrag);
window.addEventListener("pointercancel", endDrag);

function enableDemo() {
  mode = "demo";
  try {
    const saved = localStorage.getItem(demoKey);
    if (saved) chart = expandChart(JSON.parse(saved));
  } catch {
    chart = createChart();
  }
  ready = true;
  setStatus("本機試用");
  render();
}

authButton.addEventListener("click", async () => {
  authButton.disabled = true;
  try {
    if (user) await cloud.signOut();
    else await cloud.signIn();
  } catch (error) {
    const message = error.code === "auth/popup-blocked"
      ? "瀏覽器封鎖了登入視窗，請允許彈出視窗後再試一次。"
      : "登入狀態無法變更，請再試一次。";
    if (error.code !== "auth/popup-closed-by-user") notice(message, true);
  } finally {
    authButton.disabled = false;
  }
});

async function initialize() {
  render();
  if (isLocal && new URLSearchParams(location.search).has("demo")) {
    enableDemo();
    return;
  }
  try {
    const response = await fetch("/__/firebase/init.json");
    if (!response.ok) {
      if (isLocal) {
        enableDemo();
        return;
      }
      throw new Error("Firebase Hosting 未提供設定。");
    }
    const config = await response.json();
    const { connectFirebase } = await import("./firebase.mjs");
    cloud = connectFirebase(config);
    mode = "cloud";
    cloud.onUser(activeUser => {
      stopWatching?.();
      if (dialog.open) dialog.close();
      user = activeUser;
      selected = null;
      lastChange = null;
      search.value = "";
      waitingOnly = false;
      get("waiting-button").setAttribute("aria-pressed", "false");
      chart = createChart();
      ready = false;
      authButton.hidden = false;
      authButton.textContent = user ? "登出" : "Google 登入";
      if (!user) {
        setStatus("尚未登入");
        notice("使用 Google 帳號登入後，即可編輯及同步你的班級座位表。");
        render();
        return;
      }
      notice();
      setStatus("載入座位表");
      render();
      stopWatching = cloud.watch(user.uid, (next, cached) => {
        chart = next;
        ready = !cached;
        if (!Object.hasOwn(chart.students, selected)) selected = null;
        setStatus(cached ? "等待連線" : busy ? "儲存中" : "已同步", !cached && !busy);
        render();
      }, () => {
        ready = false;
        setStatus("連線失敗");
        notice("無法讀取 Firebase 座位表，請確認專案設定後重新整理。", true);
        render();
      });
    });
  } catch {
    setStatus("連線失敗");
    notice("無法載入 Firebase 設定，請重新整理後再試一次。", true);
  }
}

initialize();
