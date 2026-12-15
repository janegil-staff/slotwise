// src/time.ts
var MINUTE = 6e4;
var DAY = 24 * 60 * MINUTE;
function toMs(input) {
  const ms = input instanceof Date ? input.getTime() : typeof input === "number" ? input : Date.parse(input);
  if (Number.isNaN(ms)) throw new TypeError(`slotwise: invalid date "${String(input)}"`);
  return ms;
}
var formatters = /* @__PURE__ */ new Map();
function formatter(timeZone) {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
    formatters.set(timeZone, f);
  }
  return f;
}
function localParts(ms, timeZone) {
  const out = {};
  for (const p of formatter(timeZone).formatToParts(new Date(ms))) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return {
    year: out.year,
    month: out.month,
    day: out.day,
    hour: out.hour,
    minute: out.minute,
    second: out.second
  };
}
function offsetAt(ms, timeZone) {
  const p = localParts(ms, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(ms / 1e3) * 1e3;
}
function zonedToUtc(year, month, day, minutesOfDay, timeZone) {
  const naive = Date.UTC(year, month - 1, day) + minutesOfDay * MINUTE;
  const first = naive - offsetAt(naive, timeZone);
  const second = naive - offsetAt(first, timeZone);
  return second;
}
function localDateKey(ms, timeZone) {
  const p = localParts(ms, timeZone);
  return dateKey(p.year, p.month, p.day);
}
function dateKey(year, month, day) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
function parseClock(value) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!m) throw new TypeError(`slotwise: invalid time "${value}", expected "HH:MM"`);
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 24 || min > 59 || h === 24 && min !== 0) {
    throw new TypeError(`slotwise: invalid time "${value}"`);
  }
  return h * 60 + min;
}

// src/slots.ts
var WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
function assertMinutes(name, value, min) {
  if (!Number.isFinite(value) || value < min) {
    throw new RangeError(`slotwise: ${name} must be a number >= ${min}`);
  }
}
function openWindows(opts, from, to) {
  const { timeZone, weekly, overrides = {} } = opts;
  const windows = [];
  const first = localParts(from - DAY, timeZone);
  let cursor = Date.UTC(first.year, first.month - 1, first.day);
  const last = localParts(to, timeZone);
  const stop = Date.UTC(last.year, last.month - 1, last.day);
  for (; cursor <= stop; cursor += DAY) {
    const d = new Date(cursor);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    const key = dateKey(y, m, day);
    const ranges = overrides[key] ?? weekly[WEEKDAYS[d.getUTCDay()]] ?? [];
    for (const range of ranges) {
      let startMin = parseClock(range.start);
      let endMin = parseClock(range.end);
      if (endMin <= startMin) endMin += 24 * 60;
      if (opts.align) startMin = Math.ceil(startMin / opts.align) * opts.align;
      if (startMin >= endMin) continue;
      const start = zonedToUtc(y, m, day, startMin, timeZone);
      const end = zonedToUtc(y, m, day, endMin, timeZone);
      if (end > start) windows.push({ start, end });
    }
  }
  windows.sort((a, b) => a.start - b.start);
  return windows;
}
function getSlots(opts) {
  const from = toMs(opts.from);
  const to = toMs(opts.to);
  const duration = opts.duration;
  const step = opts.step ?? duration;
  const before = opts.bufferBefore ?? 0;
  const after = opts.bufferAfter ?? 0;
  const capacity = opts.capacity ?? 1;
  const earliest = toMs(opts.now ?? Date.now()) + (opts.minNotice ?? 0) * MINUTE;
  assertMinutes("duration", duration, 1);
  assertMinutes("step", step, 1);
  assertMinutes("bufferBefore", before, 0);
  assertMinutes("bufferAfter", after, 0);
  assertMinutes("capacity", capacity, 1);
  if (opts.align !== void 0) assertMinutes("align", opts.align, 1);
  if (opts.maxPerDay !== void 0) assertMinutes("maxPerDay", opts.maxPerDay, 0);
  if (to <= from) return [];
  const busy = (opts.busy ?? []).map((b) => ({ start: toMs(b.start), end: toMs(b.end) })).filter((b) => b.end > b.start).sort((a, b) => a.start - b.start);
  const perDay = /* @__PURE__ */ new Map();
  if (opts.maxPerDay !== void 0) {
    for (const b of busy) {
      const key = localDateKey(b.start, opts.timeZone);
      perDay.set(key, (perDay.get(key) ?? 0) + 1);
    }
  }
  const slots = [];
  const seen = /* @__PURE__ */ new Set();
  const len = duration * MINUTE;
  for (const w of openWindows(opts, from, to)) {
    for (let s = w.start; s + len <= w.end; s += step * MINUTE) {
      const e = s + len;
      if (s < from || e > to || s < earliest || seen.has(s)) continue;
      const pad = (before + after) * MINUTE;
      const lo = s - pad;
      const hi = e + pad;
      let clashes = 0;
      for (const b of busy) {
        if (b.start >= hi) break;
        if (b.end > lo) clashes++;
      }
      if (clashes >= capacity) continue;
      if (opts.maxPerDay !== void 0 && (perDay.get(localDateKey(s, opts.timeZone)) ?? 0) >= opts.maxPerDay) {
        continue;
      }
      seen.add(s);
      slots.push({ start: new Date(s), end: new Date(e) });
    }
  }
  return slots.sort((a, b) => a.start.getTime() - b.start.getTime());
}
function isAvailable(opts, start) {
  const s = toMs(start);
  const slots = getSlots({
    ...opts,
    from: s,
    to: s + opts.duration * MINUTE,
    step: 1
  });
  return slots.some((slot) => slot.start.getTime() === s);
}
function nextAvailable(opts) {
  const maxDays = opts.maxDays ?? 60;
  assertMinutes("maxDays", maxDays, 1);
  const start = toMs(opts.from);
  const limit = start + maxDays * DAY;
  const chunk = 7 * DAY;
  for (let from = start; from < limit; from += chunk) {
    const to = Math.min(from + chunk + opts.duration * MINUTE, limit);
    const found = getSlots({ ...opts, from, to });
    if (found.length > 0) return found[0];
  }
  return null;
}
function groupByDay(slots, timeZone) {
  const out = {};
  for (const slot of slots) {
    const key = localDateKey(slot.start.getTime(), timeZone);
    (out[key] ?? (out[key] = [])).push(slot);
  }
  return out;
}

// src/resources.ts
function optionsFor(resource, shared) {
  const timeZone = resource.timeZone ?? shared.timeZone;
  const weekly = resource.weekly ?? shared.weekly;
  if (!timeZone) throw new TypeError(`slotwise: resource "${resource.id}" has no timeZone`);
  if (!weekly) throw new TypeError(`slotwise: resource "${resource.id}" has no weekly hours`);
  return {
    ...shared,
    timeZone,
    weekly,
    overrides: resource.overrides ?? shared.overrides,
    busy: resource.busy,
    capacity: resource.capacity,
    maxPerDay: resource.maxPerDay
  };
}
function assertUniqueIds(resources) {
  const ids = /* @__PURE__ */ new Set();
  for (const r of resources) {
    if (ids.has(r.id)) throw new TypeError(`slotwise: duplicate resource id "${r.id}"`);
    ids.add(r.id);
  }
}
function getResourceSlots(resources, shared) {
  assertUniqueIds(resources);
  const byStart = /* @__PURE__ */ new Map();
  resources.forEach((resource) => {
    for (const slot of getSlots(optionsFor(resource, shared))) {
      const key = slot.start.getTime();
      const existing = byStart.get(key);
      if (existing) existing.resourceIds.push(resource.id);
      else byStart.set(key, { ...slot, resourceIds: [resource.id] });
    }
  });
  return [...byStart.values()].sort((a, b) => a.start.getTime() - b.start.getTime());
}
function assignResource(resources, shared, start, strategy = "fewest") {
  assertUniqueIds(resources);
  const s = toMs(start);
  const free = resources.filter((r) => isAvailable(optionsFor(r, { ...shared, from: s, to: s }), s));
  if (free.length === 0) return null;
  if (strategy === "first") return free[0].id;
  let best = free[0];
  let bestCount = Infinity;
  for (const r of free) {
    const tz = r.timeZone ?? shared.timeZone;
    const day = localDateKey(s, tz);
    const count = (r.busy ?? []).filter((b) => localDateKey(toMs(b.start), tz) === day).length;
    if (count < bestCount) {
      best = r;
      bestCount = count;
    }
  }
  return best.id;
}

// src/overlaps.ts
function findOverlaps(intervals, capacity = 1) {
  const edges = [];
  intervals.forEach((iv, index) => {
    const start = toMs(iv.start);
    const end = toMs(iv.end);
    if (end <= start) return;
    edges.push({ at: start, index, open: true }, { at: end, index, open: false });
  });
  edges.sort((a, b) => a.at - b.at || Number(a.open) - Number(b.open));
  const active = /* @__PURE__ */ new Set();
  const out = [];
  let current = null;
  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    if (edge.open) active.add(edge.index);
    else active.delete(edge.index);
    if (i + 1 < edges.length && edges[i + 1].at === edge.at) continue;
    if (active.size > capacity) {
      if (current) {
        current.end = new Date(edge.at);
        out.push(current);
      }
      current = { start: new Date(edge.at), end: new Date(edge.at), indexes: [...active].sort((a, b) => a - b) };
    } else if (current) {
      current.end = new Date(edge.at);
      out.push(current);
      current = null;
    }
  }
  return out;
}
export {
  assignResource,
  findOverlaps,
  getResourceSlots,
  getSlots,
  groupByDay,
  isAvailable,
  localDateKey,
  nextAvailable,
  zonedToUtc
};
