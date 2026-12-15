// src/index.ts
export { getSlots, isAvailable, nextAvailable, groupByDay } from "./slots.js";
export { getResourceSlots, assignResource } from "./resources.js";
export { findOverlaps } from "./overlaps.js";
export { zonedToUtc, localDateKey } from "./time.js";
export type {
  AssignStrategy,
  DateInput,
  DateOverrides,
  Interval,
  NextAvailableOptions,
  Overlap,
  Resource,
  ResourceSlot,
  SharedSlotOptions,
  Slot,
  SlotOptions,
  TimeRange,
  Weekday,
  WeeklyHours,
} from "./types.js";
