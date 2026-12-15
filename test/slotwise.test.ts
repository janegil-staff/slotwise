// test/slotwise.test.ts
import { describe, expect, it } from "vitest";
import { findOverlaps, getSlots, groupByDay, isAvailable, zonedToUtc } from "../src/index.js";
import type { SlotOptions } from "../src/index.js";

const OSLO = "Europe/Oslo";
const iso = (s: { start: Date }) => s.start.toISOString();

// Mon 2026-12-14 is a Monday. Oslo is UTC+1 in winter.
const base: SlotOptions = {
  timeZone: OSLO,
  weekly: { mon: [{ start: "09:00", end: "12:00" }] },
  from: "2026-12-14T00:00:00Z",
  to: "2026-12-15T00:00:00Z",
  duration: 60,
  now: "2026-12-01T00:00:00Z",
};

describe("zonedToUtc", () => {
  it("handles winter and summer offsets", () => {
    expect(new Date(zonedToUtc(2026, 12, 14, 9 * 60, OSLO)).toISOString()).toBe("2026-12-14T08:00:00.000Z");
    expect(new Date(zonedToUtc(2026, 7, 1, 9 * 60, OSLO)).toISOString()).toBe("2026-07-01T07:00:00.000Z");
  });
});

describe("getSlots", () => {
  it("splits opening hours into slots in local time", () => {
    expect(getSlots(base).map(iso)).toEqual([
      "2026-12-14T08:00:00.000Z",
      "2026-12-14T09:00:00.000Z",
      "2026-12-14T10:00:00.000Z",
    ]);
  });

  it("supports a step shorter than the duration", () => {
    expect(getSlots({ ...base, step: 30 })).toHaveLength(5);
  });

  it("skips busy time", () => {
    const slots = getSlots({ ...base, busy: [{ start: "2026-12-14T09:00:00Z", end: "2026-12-14T10:00:00Z" }] });
    expect(slots.map(iso)).toEqual(["2026-12-14T08:00:00.000Z", "2026-12-14T10:00:00.000Z"]);
  });

  it("applies buffers around existing bookings", () => {
    const slots = getSlots({
      ...base,
      step: 30,
      bufferAfter: 15,
      busy: [{ start: "2026-12-14T09:30:00Z", end: "2026-12-14T10:00:00Z" }],
    });
    // 08:00Z slot + 15 min buffer ends 09:15Z, before the 09:30Z booking: fine.
    // 08:30Z slot + buffer ends 09:45Z → clashes.
    // 10:00Z slot starts right as the booking ends, inside its 15 min buffer → clashes.
    expect(slots.map(iso)).toEqual(["2026-12-14T08:00:00.000Z"]);
  });

  it("keeps the buffer after an existing booking", () => {
    const busy = [{ start: "2026-12-14T08:00:00Z", end: "2026-12-14T09:00:00Z" }];
    const slots = getSlots({ ...base, step: 15, bufferAfter: 15, busy });
    expect(slots[0].start.toISOString()).toBe("2026-12-14T09:15:00.000Z");
  });

  it("adds before and after buffers between bookings", () => {
    const busy = [{ start: "2026-12-14T08:00:00Z", end: "2026-12-14T09:00:00Z" }];
    const slots = getSlots({ ...base, step: 5, bufferBefore: 10, bufferAfter: 5, busy });
    expect(slots[0].start.toISOString()).toBe("2026-12-14T09:15:00.000Z");
  });

  it("allows overlapping bookings up to capacity", () => {
    const busy = [{ start: "2026-12-14T08:00:00Z", end: "2026-12-14T09:00:00Z" }];
    expect(getSlots({ ...base, busy })).toHaveLength(2);
    expect(getSlots({ ...base, busy, capacity: 2 })).toHaveLength(3);
  });

  it("respects minimum notice", () => {
    const slots = getSlots({ ...base, now: "2026-12-14T08:30:00Z", minNotice: 60 });
    expect(slots.map(iso)).toEqual(["2026-12-14T10:00:00.000Z"]);
  });

  it("uses date overrides, including closed days", () => {
    expect(getSlots({ ...base, overrides: { "2026-12-14": [] } })).toEqual([]);
    const special = getSlots({ ...base, overrides: { "2026-12-14": [{ start: "18:00", end: "19:00" }] } });
    expect(special.map(iso)).toEqual(["2026-12-14T17:00:00.000Z"]);
  });

  it("handles opening hours past midnight", () => {
    const slots = getSlots({
      ...base,
      weekly: { mon: [{ start: "23:00", end: "01:00" }] },
      to: "2026-12-16T00:00:00Z",
    });
    expect(slots.map(iso)).toEqual(["2026-12-14T22:00:00.000Z", "2026-12-14T23:00:00.000Z"]);
  });

  it("keeps local hours across a DST change", () => {
    // Oslo switches to summer time on Sun 2026-03-29.
    const slots = getSlots({
      ...base,
      weekly: { sat: [{ start: "09:00", end: "10:00" }], mon: [{ start: "09:00", end: "10:00" }] },
      from: "2026-03-28T00:00:00Z",
      to: "2026-03-31T00:00:00Z",
      now: "2026-01-01T00:00:00Z",
    });
    expect(slots.map(iso)).toEqual(["2026-03-28T08:00:00.000Z", "2026-03-30T07:00:00.000Z"]);
  });

  it("only returns slots fully inside the search window", () => {
    const slots = getSlots({ ...base, from: "2026-12-14T08:30:00Z", to: "2026-12-14T10:30:00Z" });
    expect(slots.map(iso)).toEqual(["2026-12-14T09:00:00.000Z"]);
  });

  it("rejects bad input", () => {
    expect(() => getSlots({ ...base, duration: 0 })).toThrow(RangeError);
    expect(() => getSlots({ ...base, weekly: { mon: [{ start: "9am", end: "12:00" }] } })).toThrow(TypeError);
  });
});

describe("isAvailable", () => {
  it("checks a single start time", () => {
    const opts = { ...base, busy: [{ start: "2026-12-14T09:00:00Z", end: "2026-12-14T10:00:00Z" }] };
    expect(isAvailable(opts, "2026-12-14T08:00:00Z")).toBe(true);
    expect(isAvailable(opts, "2026-12-14T08:30:00Z")).toBe(false);
    expect(isAvailable(opts, "2026-12-14T10:15:00Z")).toBe(false); // would end after closing
    expect(isAvailable(opts, "2026-12-14T10:00:00Z")).toBe(true);
  });
});

describe("groupByDay", () => {
  it("groups by local date, not UTC date", () => {
    const slots = getSlots({
      ...base,
      weekly: { mon: [{ start: "00:00", end: "01:00" }] },
      from: "2026-12-13T12:00:00Z",
    });
    expect(slots.map(iso)).toEqual(["2026-12-13T23:00:00.000Z"]);
    // 00:00 Oslo on Monday is 23:00Z on Sunday.
    expect(Object.keys(groupByDay(slots, OSLO))).toEqual(["2026-12-14"]);
  });
});

describe("findOverlaps", () => {
  it("finds double bookings", () => {
    const result = findOverlaps([
      { start: "2026-12-14T08:00:00Z", end: "2026-12-14T09:00:00Z" },
      { start: "2026-12-14T08:30:00Z", end: "2026-12-14T09:30:00Z" },
      { start: "2026-12-14T10:00:00Z", end: "2026-12-14T11:00:00Z" },
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].start.toISOString()).toBe("2026-12-14T08:30:00.000Z");
    expect(result[0].end.toISOString()).toBe("2026-12-14T09:00:00.000Z");
    expect(result[0].indexes).toEqual([0, 1]);
  });

  it("treats back-to-back bookings as fine", () => {
    expect(
      findOverlaps([
        { start: "2026-12-14T08:00:00Z", end: "2026-12-14T09:00:00Z" },
        { start: "2026-12-14T09:00:00Z", end: "2026-12-14T10:00:00Z" },
      ]),
    ).toEqual([]);
  });

  it("respects capacity", () => {
    const three = [
      { start: "2026-12-14T08:00:00Z", end: "2026-12-14T09:00:00Z" },
      { start: "2026-12-14T08:00:00Z", end: "2026-12-14T09:00:00Z" },
      { start: "2026-12-14T08:30:00Z", end: "2026-12-14T09:00:00Z" },
    ];
    expect(findOverlaps(three, 2)).toHaveLength(1);
    expect(findOverlaps(three, 3)).toEqual([]);
  });
});
