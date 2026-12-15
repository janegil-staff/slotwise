// test/v02.test.ts
import { describe, expect, it } from "vitest";
import { assignResource, getResourceSlots, getSlots, nextAvailable } from "../src/index.js";
import type { Resource, SlotOptions } from "../src/index.js";

const OSLO = "Europe/Oslo";
const iso = (s: { start: Date }) => s.start.toISOString();

// Mon 2026-12-14. Oslo = UTC+1.
const base: SlotOptions = {
  timeZone: OSLO,
  weekly: { mon: [{ start: "09:00", end: "12:00" }] },
  from: "2026-12-14T00:00:00Z",
  to: "2026-12-15T00:00:00Z",
  duration: 60,
  now: "2026-12-01T00:00:00Z",
};

describe("align", () => {
  it("snaps starts to clean marks", () => {
    const weekly = { mon: [{ start: "09:10", end: "11:00" }] };
    expect(getSlots({ ...base, weekly, step: 30 }).map(iso)).toEqual([
      "2026-12-14T08:10:00.000Z",
      "2026-12-14T08:40:00.000Z",
    ]);
    expect(getSlots({ ...base, weekly, step: 30, align: 30 }).map(iso)).toEqual([
      "2026-12-14T08:30:00.000Z",
      "2026-12-14T09:00:00.000Z",
    ]);
  });
});

describe("maxPerDay", () => {
  const busy = [
    { start: "2026-12-14T08:00:00Z", end: "2026-12-14T09:00:00Z" },
    { start: "2026-12-14T09:00:00Z", end: "2026-12-14T10:00:00Z" },
  ];

  it("closes the day once the limit is reached", () => {
    expect(getSlots({ ...base, busy, maxPerDay: 3 })).toHaveLength(1);
    expect(getSlots({ ...base, busy, maxPerDay: 2 })).toEqual([]);
  });

  it("counts by local day, not UTC day", () => {
    // 23:30Z Sunday is 00:30 Monday in Oslo, so it counts toward Monday.
    const late = [{ start: "2026-12-13T23:30:00Z", end: "2026-12-13T23:45:00Z" }];
    expect(getSlots({ ...base, busy: late, maxPerDay: 1 })).toEqual([]);
  });

  it("rejects negative limits", () => {
    expect(() => getSlots({ ...base, maxPerDay: -1 })).toThrow(RangeError);
  });
});

describe("nextAvailable", () => {
  it("finds the first slot without a date range", () => {
    const { to: _to, ...opts } = base;
    const slot = nextAvailable({ ...opts, from: "2026-12-15T00:00:00Z" });
    expect(slot?.start.toISOString()).toBe("2026-12-21T08:00:00.000Z"); // next Monday
  });

  it("finds slots far ahead, across chunk borders", () => {
    const { to: _to, ...opts } = base;
    const slot = nextAvailable({
      ...opts,
      from: "2026-12-14T00:00:00Z",
      overrides: Object.fromEntries(
        ["2026-12-14", "2026-12-21", "2026-12-28", "2027-01-04"].map((d) => [d, []]),
      ),
    });
    expect(slot?.start.toISOString()).toBe("2027-01-11T08:00:00.000Z");
  });

  it("returns null when nothing is free in range", () => {
    const { to: _to, ...opts } = base;
    expect(nextAvailable({ ...opts, weekly: {}, maxDays: 30 })).toBeNull();
  });
});

describe("resources", () => {
  const shared = {
    timeZone: OSLO,
    weekly: { mon: [{ start: "09:00", end: "11:00" }] },
    from: "2026-12-14T00:00:00Z",
    to: "2026-12-15T00:00:00Z",
    duration: 60,
    now: "2026-12-01T00:00:00Z",
  };
  const anna: Resource = { id: "anna", busy: [{ start: "2026-12-14T08:00:00Z", end: "2026-12-14T09:00:00Z" }] };
  const ola: Resource = { id: "ola", weekly: { mon: [{ start: "10:00", end: "12:00" }] } };

  it("merges slots and lists who is free", () => {
    const slots = getResourceSlots([anna, ola], shared);
    expect(slots.map((s) => [iso(s), s.resourceIds])).toEqual([
      ["2026-12-14T09:00:00.000Z", ["anna", "ola"]],
      ["2026-12-14T10:00:00.000Z", ["ola"]],
    ]);
  });

  it("assigns the free resource with the fewest bookings that day", () => {
    const { from: _f, to: _t, ...rest } = shared;
    expect(assignResource([anna, ola], rest, "2026-12-14T09:00:00Z")).toBe("ola");
    expect(assignResource([anna, ola], rest, "2026-12-14T09:00:00Z", "first")).toBe("anna");
    expect(assignResource([anna, ola], rest, "2026-12-14T08:00:00Z")).toBeNull();
  });

  it("requires unique ids and hours from somewhere", () => {
    expect(() => getResourceSlots([anna, { id: "anna" }], shared)).toThrow(/duplicate/);
    const { weekly: _w, ...noHours } = shared;
    expect(() => getResourceSlots([{ id: "x" }], noHours)).toThrow(/weekly/);
  });
});
