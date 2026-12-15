// src/slots.ts
import type { DateInput, NextAvailableOptions, Slot, SlotOptions, TimeRange, Weekday } from "./types.js";
import { DAY, MINUTE, dateKey, localDateKey, localParts, parseClock, toMs, zonedToUtc } from "./time.js";

const WEEKDAYS: Weekday[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

interface Window {
  start: number;
  end: number;
}

function assertMinutes(name: string, value: number, min: number): void {
  if (!Number.isFinite(value) || value < min) {
    throw new RangeError(`slotwise: ${name} must be a number >= ${min}`);
  }
}

/** Opening windows (as instants) for every local date touching [from, to]. */
function openWindows(opts: SlotOptions, from: number, to: number): Window[] {
  const { timeZone, weekly, overrides = {} } = opts;
  const windows: Window[] = [];

  // Start one day early so overnight ranges from the previous day are included.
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
    const ranges: TimeRange[] = overrides[key] ?? weekly[WEEKDAYS[d.getUTCDay()]] ?? [];

    for (const range of ranges) {
      let startMin = parseClock(range.start);
      let endMin = parseClock(range.end);
      if (endMin <= startMin) endMin += 24 * 60; // runs past midnight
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

/** Every bookable slot in the search window. */
export function getSlots(opts: SlotOptions): Slot[] {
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
  if (opts.align !== undefined) assertMinutes("align", opts.align, 1);
  if (opts.maxPerDay !== undefined) assertMinutes("maxPerDay", opts.maxPerDay, 0);
  if (to <= from) return [];

  const busy = (opts.busy ?? [])
    .map((b) => ({ start: toMs(b.start), end: toMs(b.end) }))
    .filter((b) => b.end > b.start)
    .sort((a, b) => a.start - b.start);

  const perDay = new Map<string, number>();
  if (opts.maxPerDay !== undefined) {
    for (const b of busy) {
      const key = localDateKey(b.start, opts.timeZone);
      perDay.set(key, (perDay.get(key) ?? 0) + 1);
    }
  }

  const slots: Slot[] = [];
  const seen = new Set<number>();
  const len = duration * MINUTE;

  for (const w of openWindows(opts, from, to)) {
    for (let s = w.start; s + len <= w.end; s += step * MINUTE) {
      const e = s + len;
      if (s < from || e > to || s < earliest || seen.has(s)) continue;

      // Every booking, existing or new, gets `before` minutes ahead of it and `after` minutes behind it.
      // So a candidate needs (before + after) free minutes on each side of any busy interval.
      const pad = (before + after) * MINUTE;
      const lo = s - pad;
      const hi = e + pad;
      let clashes = 0;
      for (const b of busy) {
        if (b.start >= hi) break;
        if (b.end > lo) clashes++;
      }
      if (clashes >= capacity) continue;
      if (opts.maxPerDay !== undefined && (perDay.get(localDateKey(s, opts.timeZone)) ?? 0) >= opts.maxPerDay) {
        continue;
      }

      seen.add(s);
      slots.push({ start: new Date(s), end: new Date(e) });
    }
  }

  return slots.sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** True if a slot of `opts.duration` minutes can start exactly at `start`. */
export function isAvailable(opts: Omit<SlotOptions, "from" | "to" | "step">, start: DateInput): boolean {
  const s = toMs(start);
  const slots = getSlots({
    ...opts,
    from: s,
    to: s + opts.duration * MINUTE,
    step: 1,
  });
  return slots.some((slot) => slot.start.getTime() === s);
}

/** The first bookable slot at or after `from`, searching up to `maxDays` ahead (default 60). */
export function nextAvailable(opts: NextAvailableOptions): Slot | null {
  const maxDays = opts.maxDays ?? 60;
  assertMinutes("maxDays", maxDays, 1);
  const start = toMs(opts.from);
  const limit = start + maxDays * DAY;
  const chunk = 7 * DAY;

  for (let from = start; from < limit; from += chunk) {
    // Overlap chunks by one slot length so a slot on a chunk border isn't missed.
    const to = Math.min(from + chunk + opts.duration * MINUTE, limit);
    const found = getSlots({ ...opts, from, to });
    if (found.length > 0) return found[0];
  }
  return null;
}

/** Group slots by local date "YYYY-MM-DD" in the given time zone. */
export function groupByDay(slots: Slot[], timeZone: string): Record<string, Slot[]> {
  const out: Record<string, Slot[]> = {};
  for (const slot of slots) {
    const key = localDateKey(slot.start.getTime(), timeZone);
    (out[key] ??= []).push(slot);
  }
  return out;
}
