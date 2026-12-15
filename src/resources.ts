// src/resources.ts
import type { AssignStrategy, DateInput, Resource, ResourceSlot, SharedSlotOptions, SlotOptions } from "./types.js";
import { getSlots, isAvailable } from "./slots.js";
import { localDateKey, toMs } from "./time.js";

function optionsFor(resource: Resource, shared: SharedSlotOptions): SlotOptions {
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
    maxPerDay: resource.maxPerDay,
  };
}

function assertUniqueIds(resources: Resource[]): void {
  const ids = new Set<string>();
  for (const r of resources) {
    if (ids.has(r.id)) throw new TypeError(`slotwise: duplicate resource id "${r.id}"`);
    ids.add(r.id);
  }
}

/**
 * Slots where at least one resource is free, merged across resources.
 * Use it for "any available staff" booking.
 */
export function getResourceSlots(resources: Resource[], shared: SharedSlotOptions): ResourceSlot[] {
  assertUniqueIds(resources);
  const byStart = new Map<number, ResourceSlot>();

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

/**
 * Pick a free resource for a slot starting at `start`, or null if none is free.
 * Call it on the server right before saving the booking.
 */
export function assignResource(
  resources: Resource[],
  shared: Omit<SharedSlotOptions, "from" | "to" | "step">,
  start: DateInput,
  strategy: AssignStrategy = "fewest",
): string | null {
  assertUniqueIds(resources);
  const s = toMs(start);
  const free = resources.filter((r) => isAvailable(optionsFor(r, { ...shared, from: s, to: s }), s));
  if (free.length === 0) return null;
  if (strategy === "first") return free[0].id;

  let best = free[0];
  let bestCount = Infinity;
  for (const r of free) {
    const tz = r.timeZone ?? shared.timeZone!;
    const day = localDateKey(s, tz);
    const count = (r.busy ?? []).filter((b) => localDateKey(toMs(b.start), tz) === day).length;
    if (count < bestCount) {
      best = r;
      bestCount = count;
    }
  }
  return best.id;
}
