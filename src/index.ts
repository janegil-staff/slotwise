// src/index.ts
export { getSlots, isAvailable, groupByDay } from "./slots.js";
export { findOverlaps } from "./overlaps.js";
export { zonedToUtc, localDateKey } from "./time.js";
export type {
  DateInput,
  DateOverrides,
  Interval,
  Overlap,
  Slot,
  SlotOptions,
  TimeRange,
  Weekday,
  WeeklyHours,
} from "./types.js";
