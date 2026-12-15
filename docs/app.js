// docs/app.js
import {
  assignResource,
  getResourceSlots,
  groupByDay,
  localDateKey,
  nextAvailable,
  zonedToUtc,
} from "./slotwise.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const DAY_NAMES = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };

const STAFF = [
  { id: "anna", name: "Anna", color: "var(--anna)", note: "shop hours" },
  { id: "ola", name: "Ola", color: "var(--ola)", note: "shop hours" },
  {
    id: "kari",
    name: "Kari",
    color: "var(--kari)",
    note: "Tue–Sat 12–20",
    weekly: Object.fromEntries(["tue", "wed", "thu", "fri", "sat"].map((d) => [d, [{ start: "12:00", end: "20:00" }]])),
  },
];

const state = {
  hours: {
    mon: { on: true, start: "09:00", end: "17:00" },
    tue: { on: true, start: "09:00", end: "17:00" },
    wed: { on: true, start: "09:00", end: "17:00" },
    thu: { on: true, start: "09:00", end: "19:00" },
    fri: { on: true, start: "09:00", end: "16:00" },
    sat: { on: true, start: "10:00", end: "14:00" },
    sun: { on: false, start: "10:00", end: "14:00" },
  },
  staffOn: { anna: true, ola: true, kari: true },
  bookings: loadBookings(), // [{ start, end, staff }]
  weekOffset: 0,
};

const $ = (id) => document.getElementById(id);

// ---------- persistence (per visitor, optional) ----------
function loadBookings() {
  try {
    const raw = JSON.parse(localStorage.getItem("slotwise-demo") || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}
function saveBookings() {
  try {
    localStorage.setItem("slotwise-demo", JSON.stringify(state.bookings));
  } catch {
    /* storage unavailable: keep in memory */
  }
}

// ---------- options from the UI ----------
const num = (id) => ($(id).value === "" ? undefined : Number($(id).value));

function weeklyFromState() {
  const weekly = {};
  for (const d of DAYS) {
    const h = state.hours[d];
    if (!h.on) continue;
    weekly[d] = splitForLunch(h.start, h.end);
  }
  return weekly;
}

function splitForLunch(start, end) {
  if (!$("lunch").checked || !(start < "12:00" && end > "12:30")) return [{ start, end }];
  return [
    { start, end: "12:00" },
    { start: "12:30", end },
  ];
}

function sharedOptions() {
  return {
    timeZone: $("timeZone").value,
    weekly: weeklyFromState(),
    duration: num("duration"),
    step: num("step"),
    bufferAfter: num("bufferAfter"),
    align: num("align"),
    minNotice: num("minNotice"),
  };
}

function resources() {
  const maxPerDay = num("maxPerDay");
  return STAFF.filter((s) => state.staffOn[s.id]).map((s) => ({
    id: s.id,
    weekly: s.weekly ? withLunch(s.weekly) : undefined,
    maxPerDay,
    busy: state.bookings.filter((b) => b.staff === s.id),
  }));
}

function withLunch(weekly) {
  return Object.fromEntries(Object.entries(weekly).map(([d, ranges]) => [d, ranges.flatMap((r) => splitForLunch(r.start, r.end))]));
}

// ---------- week math in the chosen zone ----------
function weekRange(timeZone) {
  const [y, m, d] = localDateKey(Date.now(), timeZone).split("-").map(Number);
  const todayUtc = Date.UTC(y, m - 1, d);
  const weekday = (new Date(todayUtc).getUTCDay() + 6) % 7; // Monday = 0
  const monday = new Date(todayUtc - weekday * DAY_MS + state.weekOffset * 7 * DAY_MS);
  const days = Array.from({ length: 8 }, (_, i) => new Date(monday.getTime() + i * DAY_MS));
  const toInstant = (date) => zonedToUtc(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), 0, timeZone);
  return {
    from: toInstant(days[0]),
    to: toInstant(days[7]),
    keys: days.slice(0, 7).map((x) => x.toISOString().slice(0, 10)),
    todayKey: localDateKey(Date.now(), timeZone),
  };
}

// ---------- formatting ----------
const fmtCache = new Map();
function fmt(timeZone, options) {
  const key = timeZone + JSON.stringify(options);
  if (!fmtCache.has(key)) fmtCache.set(key, new Intl.DateTimeFormat("en-GB", { timeZone, ...options }));
  return fmtCache.get(key);
}
const clock = (ms, tz) => fmt(tz, { hour: "2-digit", minute: "2-digit" }).format(ms);
const dayLabel = (ms, tz) => fmt(tz, { weekday: "short", day: "numeric", month: "short" }).format(ms);
const staffOf = (id) => STAFF.find((s) => s.id === id);
const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// ---------- render ----------
function render() {
  const opts = sharedOptions();
  const tz = opts.timeZone;
  const res = resources();
  const week = weekRange(tz);

  const slots = res.length ? getResourceSlots(res, { ...opts, from: week.from, to: week.to }) : [];
  const byDay = groupByDay(slots, tz);
  const bookingsByDay = groupByDay(
    state.bookings
      .filter((b) => b.end > week.from && b.start < week.to)
      .map((b) => ({ start: new Date(b.start), end: new Date(b.end), staff: b.staff })),
    tz,
  );

  const first = new Date(week.from);
  const last = new Date(week.to - 1);
  $("weekLabel").textContent = `${dayLabel(first, tz)} – ${dayLabel(last, tz)}`;

  $("grid").innerHTML = week.keys
    .map((key, i) => {
      const daySlots = (byDay[key] || []).map((s) => ({ kind: "free", ...s }));
      const dayBookings = (bookingsByDay[key] || []).map((b) => ({ kind: "booked", ...b }));
      const items = [...daySlots, ...dayBookings].sort((a, b) => a.start - b.start);
      const [, mm, dd] = key.split("-");
      const body = items.length
        ? items.map((item) => (item.kind === "free" ? freeSlot(item, tz) : bookedSlot(item, tz))).join("")
        : `<div class="empty">no free slots</div>`;
      return `<div class="col${key === week.todayKey ? " today" : ""}">
        <div class="col-head"><b>${DAY_NAMES[DAYS[i]]}</b><span>${Number(dd)}.${Number(mm)}</span></div>
        <div class="slots">${body}</div>
      </div>`;
    })
    .join("");

  renderNext(opts, res, tz);
  renderCode(opts, res, week);
  renderLog(tz);
}

function freeSlot(slot, tz) {
  const dots = slot.resourceIds.map((id) => `<i class="dot" style="background:${staffOf(id).color}" title="${staffOf(id).name}"></i>`).join("");
  const who = slot.resourceIds.map((id) => staffOf(id).name).join(", ");
  return `<button class="slot" data-start="${slot.start.getTime()}" title="Free: ${who}">
    ${clock(slot.start, tz)}<span class="dots">${dots}</span></button>`;
}

function bookedSlot(b, tz) {
  const s = staffOf(b.staff);
  return `<div class="slot booked" style="background:${s.color}">${clock(b.start, tz)}<small>${s.name}</small></div>`;
}

function renderNext(opts, res, tz) {
  let best = null;
  for (const r of res) {
    const staff = staffOf(r.id);
    const found = nextAvailable({
      ...opts,
      weekly: r.weekly ?? opts.weekly,
      busy: r.busy,
      maxPerDay: r.maxPerDay,
      from: Date.now(),
      maxDays: 60,
    });
    if (found && (!best || found.start < best.slot.start)) best = { slot: found, staff };
  }
  $("nextBox").innerHTML = best
    ? `<span>Next available</span><strong>${dayLabel(best.slot.start, tz)} ${clock(best.slot.start, tz)}</strong><span>with ${best.staff.name}</span>`
    : `<span>Nothing free in the next 60 days. Open some hours or add staff.</span>`;
}

function renderCode(opts, res, week) {
  const clean = Object.fromEntries(Object.entries(opts).filter(([, v]) => v !== undefined));
  const shared = {
    ...clean,
    from: new Date(week.from).toISOString(),
    to: new Date(week.to).toISOString(),
  };
  const staff = res.map((r) => ({
    id: r.id,
    ...(r.weekly ? { weekly: "/* own hours */" } : {}),
    ...(r.maxPerDay ? { maxPerDay: r.maxPerDay } : {}),
    busy: `/* ${r.busy.length} booking${r.busy.length === 1 ? "" : "s"} */`,
  }));
  const json = (v) =>
    escapeHtml(JSON.stringify(v, null, 2))
      .replace(/&quot;(\/\*.*?\*\/)&quot;/g, '<span class="c">$1</span>')
      .replace(/&quot;([a-zA-Z]+)&quot;:/g, '<span class="k">$1</span>:')
      .replace(/&quot;(.*?)&quot;/g, '<span class="s">"$1"</span>');
  $("code").innerHTML =
    `<span class="k">import</span> { getResourceSlots } <span class="k">from</span> <span class="s">"slotwise"</span>;\n\n` +
    `<span class="k">const</span> staff = ${json(staff)};\n\n` +
    `<span class="k">const</span> slots = getResourceSlots(staff, ${json(shared)});`;
}

function renderLog(tz) {
  const sorted = [...state.bookings].sort((a, b) => a.start - b.start);
  $("log").innerHTML = sorted.length
    ? sorted
        .map((b) => {
          const s = staffOf(b.staff);
          return `<p><i class="dot" style="background:${s.color}"></i> ${dayLabel(b.start, tz)} ${clock(b.start, tz)}–${clock(b.end, tz)} · ${s.name}</p>`;
        })
        .join("")
    : `<p class="muted">No bookings yet. Click a free slot. assignResource() picks the staff member with the fewest bookings that day.</p>`;
}

// ---------- sidebar ----------
function buildSidebar() {
  $("hours").innerHTML = DAYS.map((d) => {
    const h = state.hours[d];
    return `<div class="day${h.on ? "" : " off"}" data-day="${d}">
      <input type="checkbox" ${h.on ? "checked" : ""} aria-label="${DAY_NAMES[d]} open" />
      <span>${DAY_NAMES[d]}</span>
      <input type="time" value="${h.start}" step="900" aria-label="${DAY_NAMES[d]} opens" />
      <input type="time" value="${h.end}" step="900" aria-label="${DAY_NAMES[d]} closes" />
    </div>`;
  }).join("");

  $("staff").innerHTML = STAFF.map(
    (s) => `<label class="staff"><input type="checkbox" data-staff="${s.id}" ${state.staffOn[s.id] ? "checked" : ""} />
      <i class="dot" style="background:${s.color}"></i>${s.name}<small>${s.note}</small></label>`,
  ).join("");
}

function wire() {
  document.querySelectorAll("aside select, #lunch").forEach((el) => el.addEventListener("change", render));

  $("hours").addEventListener("change", (e) => {
    const row = e.target.closest(".day");
    const d = row.dataset.day;
    const [check, start, end] = row.querySelectorAll("input");
    state.hours[d] = { on: check.checked, start: start.value || "09:00", end: end.value || "17:00" };
    row.classList.toggle("off", !check.checked);
    render();
  });

  $("staff").addEventListener("change", (e) => {
    state.staffOn[e.target.dataset.staff] = e.target.checked;
    render();
  });

  $("grid").addEventListener("click", (e) => {
    const btn = e.target.closest(".slot[data-start]");
    if (!btn) return;
    const start = Number(btn.dataset.start);
    const opts = sharedOptions();
    const staffId = assignResource(resources(), opts, start, "fewest");
    if (!staffId) return render(); // taken meanwhile
    state.bookings.push({ start, end: start + opts.duration * 60_000, staff: staffId });
    saveBookings();
    render();
  });

  $("prev").onclick = () => { state.weekOffset--; render(); };
  $("next").onclick = () => { state.weekOffset++; render(); };
  $("today").onclick = () => { state.weekOffset = 0; render(); };
  $("reset").onclick = () => { state.bookings = []; saveBookings(); render(); };

  $("install").onclick = async () => {
    try {
      await navigator.clipboard.writeText("npm install slotwise");
      $("install").textContent = "copied ✓";
      setTimeout(() => ($("install").textContent = "npm install slotwise"), 1200);
    } catch {
      /* clipboard blocked: text is still selectable */
    }
  };
}

buildSidebar();
wire();
render();
fetch("./version.txt")
  .then((r) => (r.ok ? r.text() : ""))
  .then((v) => ($("version").textContent = v.trim() ? `v${v.trim()}` : ""))
  .catch(() => {});
