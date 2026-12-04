"use strict";
const $ = id => document.getElementById(id);
const site = {
  zh: {
    locale: "zh-CN", lang: "Русский", group: "班级", refresh: "刷新", today: "今天",
    zone: "莫斯科时间", source: "学校课表", close: "关闭", unavailable: "暂时无法载入课表，请刷新重试。",
    stale: "暂时无法刷新，正在显示上次取得的课表。", loading: "正在载入课表…", synced: "最近同步",
    checking: "正在检查…", unchanged: "已检查，暂时没有新的同步数据。", updated: "已加载新的课表数据。",
    delayed: "后台同步延迟，当前显示上次成功同步的课表。",
    liveUnavailable: "学校实时课表暂时无法读取，当前显示最近可用的课表。",
    empty: "当天没有排课。", untitled: "未命名课程", time: "时间", room: "教室", teacher: "教师",
    type: "课型", stream: "分组", views: "课表视图",
    modes: ["日", "周", "月"], prev: ["上一日", "上一周", "上个月"], next: ["下一日", "下一周", "下个月"],
    names: ["工艺机械与设备", "石油与天然气工程"]
  },
  ru: {
    locale: "ru-RU", lang: "中文", group: "Группа", refresh: "Обновить", today: "Сегодня",
    zone: "Московское время", source: "Расписание САФУ", close: "Закрыть", unavailable: "Не удалось загрузить расписание. Попробуйте обновить.",
    stale: "Не удалось обновить расписание. Показаны последние полученные данные.", loading: "Загрузка расписания…", synced: "Обновлено",
    checking: "Проверка…", unchanged: "Проверено. Новых данных пока нет.", updated: "Новые данные загружены.",
    delayed: "Синхронизация задерживается. Показаны последние доступные данные.",
    liveUnavailable: "Не удалось получить данные в реальном времени. Показано последнее доступное расписание.",
    empty: "В этот день занятий нет.", untitled: "Занятие", time: "Время", room: "Аудитория", teacher: "Преподаватель",
    type: "Тип занятия", stream: "Подгруппа", views: "Вид расписания",
    modes: ["День", "Неделя", "Месяц"], prev: ["Предыдущий день", "Предыдущая неделя", "Предыдущий месяц"],
    next: ["Следующий день", "Следующая неделя", "Следующий месяц"],
    names: ["Технологические машины и оборудование", "Нефтегазовое дело"]
  }
};
const groupIds = { "111621": "20991", "111619": "20994" };
const moscow = "Europe/Moscow";
const dayFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: moscow, year: "numeric", month: "2-digit", day: "2-digit" });
const modes = ["day", "week", "month"];
const modeButtons = [...document.querySelectorAll("[data-mode]")];
const STALE_AFTER = 15 * 60_000;
const REFRESH_TIMEOUT = 12_000;
const LIVE_SCHEDULE = "https://safu-schedule-live-ysflos.lyuzunwei.chatgpt.site/schedule.json";
const fromDay = day => new Date(day + "T12:00:00Z");
function dateKey(time) {
  const parts = Object.fromEntries(dayFormatter.formatToParts(time).map(part => [part.type, part.value]));
  return [parts.year, parts.month, parts.day].join("-");
}
function shift(day, amount) {
  const value = fromDay(day);
  value.setUTCDate(value.getUTCDate() + amount);
  return dateKey(value);
}
function monday(day) {
  return shift(day, -((fromDay(day).getUTCDay() + 6) % 7));
}
function remember(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch { /* Preferences are optional. */ }
  return null;
}
const requested = new URLSearchParams(location.search).get("group") || remember("safu-group");
let group = Object.hasOwn(groupIds, requested) ? requested : "111621";
let lang = remember("safu-language") === "ru" ? "ru" : "zh";
let mode = "day";
let selected = dateKey(Date.now());
let snapshot = null;
let days = new Map();
let failed = false;
let liveUnavailable = false;
let loading = false;
let showResult = false;
let refreshResult = null;
const t = () => site[lang];
const fmt = (time, options) => new Intl.DateTimeFormat(t().locale, { timeZone: moscow, ...options }).format(time);
const fullDay = day => fmt(fromDay(day), { weekday: "long", month: "long", day: "numeric" });
const shortDay = day => fmt(fromDay(day), { weekday: "short", month: "numeric", day: "numeric" });
const clock = time => fmt(time, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
function node(tag, value = "", className = "") {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value) element.textContent = value;
  return element;
}
function button(text, action, className) {
  const element = node("button", text, className);
  element.type = "button";
  element.addEventListener("click", action);
  return element;
}
function subject(lesson) {
  if (lang === "ru") return lesson.subject || t().untitled;
  const key = lesson.subject.trim().toLowerCase().replace(/\s+/g, " ");
  const translated = safuLabels.subject[key];
  if (!translated) return lesson.subject || t().untitled;
  const languages = { ru: "俄语", de: "德语", en: "英语" };
  return lesson.lang ? translated.replace("（外语）", "（" + languages[lesson.lang] + "）") : translated;
}
function room(lesson) {
  const [building, number] = lesson.room.split("/");
  const translation = safuLabels.building[building.toUpperCase().replace(/\s/g, "")];
  return lang === "zh" && translation ? [number, translation].filter(Boolean).join(" · ") : lesson.room;
}
const kind = lesson => lang === "zh" ? safuLabels.type[lesson.type.toLowerCase()] || lesson.type : lesson.type;
const timeRange = lesson => clock(lesson.start) + "–" + clock(lesson.end);
function indexLessons() {
  days = new Map();
  for (const lesson of snapshot?.groups[group] || []) {
    const day = dateKey(lesson.start);
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(lesson);
  }
}
function showDetails(lesson) {
  $("lesson-title").textContent = subject(lesson);
  const fields = [
    [t().time, fullDay(dateKey(lesson.start)) + " · " + timeRange(lesson)],
    [t().type, kind(lesson)], [t().room, room(lesson)], [t().teacher, lesson.teacher], [t().stream, lesson.stream]
  ];
  $("lesson-info").replaceChildren(...fields.filter(([, value]) => value)
    .flatMap(([label, value]) => [node("dt", label), node("dd", value)]));
  $("details").showModal();
}
function lessonButton(lesson) {
  const main = subject(lesson);
  const card = button("", () => showDetails(lesson), "lesson");
  const meta = node("span", "", "lesson-meta");
  meta.append(node("span", timeRange(lesson)));
  if (lesson.type) meta.append(node("span", kind(lesson)));
  card.append(meta, node("strong", main));
  if (lesson.subject && lesson.subject !== main) card.append(node("span", lesson.subject, "lesson-subtitle"));
  if (lesson.room) card.append(node("span", room(lesson), "lesson-room"));
  return card;
}
function lessonsFor(day) {
  const lessons = days.get(day) || [];
  const list = node("div", "", "lesson-list");
  if (snapshot && !lessons.length) list.append(node("p", t().empty, "empty"));
  list.append(...lessons.map(lessonButton));
  return list;
}
function weekView() {
  const grid = node("div", "", "week");
  const first = monday(selected);
  for (let index = 0; index < 7; index++) {
    const day = shift(first, index);
    const column = node("section", "", "week-day");
    const heading = button(shortDay(day), () => { selected = day; mode = "day"; render(); }, "day-head");
    if (day === dateKey(Date.now())) heading.classList.add("is-today");
    column.append(heading, ...(days.get(day) || []).map(lessonButton));
    grid.append(column);
  }
  return grid;
}
function monthView() {
  const grid = node("div", "", "month");
  const first = monday(selected.slice(0, 8) + "01");
  for (let index = 0; index < 7; index++) {
    grid.append(node("span", fmt(fromDay(shift(first, index)), { weekday: "short" }), "weekday"));
  }
  for (let index = 0; index < 42; index++) {
    const day = shift(first, index);
    const count = days.get(day)?.length || 0;
    const cell = button(String(Number(day.slice(-2))), () => {
      selected = day;
      render();
      $("content").querySelector('[aria-pressed="true"]')?.focus();
    }, "month-day");
    cell.classList.toggle("is-today", day === dateKey(Date.now()));
    cell.classList.toggle("other", day.slice(0, 7) !== selected.slice(0, 7));
    cell.setAttribute("aria-pressed", String(day === selected));
    const countLabel = lang === "zh" ? count + " 节课" : "занятий: " + count;
    cell.setAttribute("aria-label", fullDay(day) + " · " + countLabel);
    if (count) cell.append(node("span", "", "mark"));
    grid.append(cell);
  }
  const daily = node("section", "", "month-lessons");
  daily.append(node("h3", fullDay(selected)), lessonsFor(selected));
  return [grid, daily];
}
function updateStatus() {
  $("refresh").disabled = loading;
  $("refresh").textContent = loading ? t().checking : t().refresh;
  const delayed = snapshot && Date.now() - Date.parse(snapshot.syncedAt) > STALE_AFTER;
  $("sync").textContent = snapshot
    ? t().synced + " · " + fmt(new Date(snapshot.syncedAt), { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    : failed ? "" : t().loading;
  $("sync").classList.toggle("sync-delayed", Boolean(delayed));
  let warning = "";
  if (failed) warning = snapshot ? t().stale : t().unavailable;
  else if (liveUnavailable) warning = t().liveUnavailable;
  else if (delayed) warning = t().delayed;
  $("error").hidden = !warning;
  $("error").textContent = warning;
  const result = $("refresh-result");
  if (result) {
    result.hidden = !refreshResult;
    result.textContent = refreshResult ? t()[refreshResult] : "";
  }
}
function render() {
  const labels = t();
  document.documentElement.lang = lang === "zh" ? "zh-Hans" : "ru";
  $("language").lang = lang === "zh" ? "ru" : "zh-Hans";
  for (const key of ["language", "refresh", "today", "zone", "source", "close"]) {
    $(key).textContent = key === "language" ? labels.lang : labels[key];
  }
  $("group-label").textContent = labels.group;
  [...$("group").options].forEach((option, index) => { option.textContent = option.value + " · " + labels.names[index]; });
  $("group").value = group;
  $("source").href = "https://ruz.narfu.ru/?timetable&group=" + groupIds[group];
  $("previous").textContent = labels.prev[modes.indexOf(mode)];
  $("next").textContent = labels.next[modes.indexOf(mode)];
  document.querySelector(".modes").setAttribute("aria-label", labels.views);
  modeButtons.forEach((item, index) => {
    item.textContent = labels.modes[index];
    item.setAttribute("aria-pressed", String(item.dataset.mode === mode));
  });
  const first = monday(selected);
  $("range").textContent = mode === "day" ? fullDay(selected) : mode === "month"
    ? fmt(fromDay(selected), { year: "numeric", month: "long" })
    : shortDay(first) + " – " + shortDay(shift(first, 6));
  $("content").replaceChildren(...(mode === "month" ? monthView() : [mode === "week" ? weekView() : lessonsFor(selected)]));
  updateStatus();
}
async function fetchSnapshot(address) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REFRESH_TIMEOUT);
  try {
    const url = new URL(address, location.href);
    url.searchParams.set("check", String(Date.now()));
    const response = await fetch(url, { cache: "no-store", credentials: "omit", signal: controller.signal });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const next = await response.json();
    if (!Number.isFinite(Date.parse(next?.syncedAt)) || Object.keys(groupIds).some(code => !Array.isArray(next.groups?.[code]))) {
      throw new Error("Invalid timetable");
    }
    return next;
  } finally {
    clearTimeout(timeout);
  }
}

async function refresh(manual = false) {
  if (manual) {
    showResult = true;
    refreshResult = "checking";
  }
  if (loading) {
    updateStatus();
    return;
  }
  loading = true;
  updateStatus();
  try {
    let next;
    try {
      next = await fetchSnapshot(LIVE_SCHEDULE);
      liveUnavailable = false;
    } catch {
      liveUnavailable = true;
      next = await fetchSnapshot("./schedule.json");
    }
    const syncedAt = Date.parse(next.syncedAt);
    const changed = !snapshot || syncedAt > Date.parse(snapshot.syncedAt)
      || (syncedAt === Date.parse(snapshot.syncedAt) && next.syncedAt > snapshot.syncedAt);
    failed = false;
    if (showResult) refreshResult = changed ? "updated" : "unchanged";
    else if (changed) refreshResult = null;
    if (changed) {
      snapshot = next;
      indexLessons();
      render();
    }
  } catch {
    failed = true;
    refreshResult = null;
  } finally {
    loading = false;
    showResult = false;
    updateStatus();
  }
}
function move(amount) {
  if (mode === "month") {
    const date = fromDay(selected.slice(0, 8) + "01");
    date.setUTCMonth(date.getUTCMonth() + amount);
    selected = dateKey(date);
  } else {
    selected = shift(selected, (mode === "week" ? 7 : 1) * amount);
  }
  render();
}
$("language").addEventListener("click", () => {
  lang = lang === "zh" ? "ru" : "zh";
  remember("safu-language", lang);
  render();
});
$("group").addEventListener("change", event => {
  group = event.target.value;
  remember("safu-group", group);
  const url = new URL(location.href);
  url.searchParams.set("group", group);
  history.replaceState(null, "", url);
  indexLessons();
  render();
});
modeButtons.forEach(item => item.addEventListener("click", () => { mode = item.dataset.mode; render(); }));
$("previous").addEventListener("click", () => move(-1));
$("next").addEventListener("click", () => move(1));
$("today").addEventListener("click", () => { selected = dateKey(Date.now()); render(); });
$("refresh").addEventListener("click", () => refresh(true));
render();
refresh();
setInterval(() => { if (document.visibilityState === "visible") refresh(); }, 60_000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refresh(); });
