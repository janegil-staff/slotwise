// src/types.ts

/** A moment in time: a Date, an ISO string or epoch milliseconds. */
export type DateInput = Date | string | number;

/** Wall-clock range in "HH:MM" (24h). If end <= start, the range runs past midnight. */
export interface TimeRange {
  start: string;
  end: string;
}

export type Weekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

/** Opening hours per weekday. A missing day means closed. */
export type WeeklyHours = Partial<Record<Weekday, TimeRange[]>>;

/** Overrides keyed by local date "YYYY-MM-DD". An empty array means closed that day. */
export type DateOverrides = Record<string, TimeRange[]>;

/** A busy period, e.g. an existing booking. */
export interface Interval {
  start: DateInput;
  end: DateInput;
}

export interface Slot {
  start: Date;
  end: Date;
}

export interface SlotOptions {
  /** IANA time zone the opening hours are written in, e.g. "Europe/Oslo". */
  timeZone: string;
  weekly: WeeklyHours;
  overrides?: DateOverrides;
  /** Search window. Slots must start at or after `from` and end at or before `to`. */
  from: DateInput;
  to: DateInput;
  /** Slot length in minutes. */
  duration: number;
  /** Minutes between candidate starts. Defaults to `duration`. */
  step?: number;
  /** Free minutes required before a slot. */
  bufferBefore?: number;
  /** Free minutes required after a slot. */
  bufferAfter?: number;
  /** Minimum minutes from `now` until a slot can start. */
  minNotice?: number;
  /** How many overlapping bookings are allowed at once. Defaults to 1. */
  capacity?: number;
  /** Existing bookings or blocked time. */
  busy?: Interval[];
  /** Snap start times to multiples of this many minutes after local midnight (e.g. 15 → :00, :15, :30, :45). */
  align?: number;
  /** Maximum bookings per local day. Every `busy` interval counts toward the day it starts on. */
  maxPerDay?: number;
  /** Override the current time (handy for tests). */
  now?: DateInput;
}

export interface NextAvailableOptions extends Omit<SlotOptions, "to"> {
  /** How many days ahead to search. Defaults to 60. */
  maxDays?: number;
}

/** A bookable person, room or machine. Any field set here overrides the shared options. */
export interface Resource {
  id: string;
  timeZone?: string;
  weekly?: WeeklyHours;
  overrides?: DateOverrides;
  busy?: Interval[];
  capacity?: number;
  maxPerDay?: number;
}

/** Shared options for every resource. `weekly` and `timeZone` may come from each resource instead. */
export type SharedSlotOptions = Omit<SlotOptions, "weekly" | "timeZone" | "busy" | "capacity" | "maxPerDay"> & {
  timeZone?: string;
  weekly?: WeeklyHours;
};

export interface ResourceSlot extends Slot {
  /** Resources free for this slot, in input order. */
  resourceIds: string[];
}

/**
 * How `assignResource` picks among free resources.
 * - "first": first free resource in input order
 * - "fewest": the one with the fewest bookings that local day (ties → input order)
 */
export type AssignStrategy = "first" | "fewest";

export interface Overlap {
  start: Date;
  end: Date;
  /** Indexes into the input array of the intervals active in this period. */
  indexes: number[];
}
