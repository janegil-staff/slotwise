// src/overlaps.ts
import type { Interval, Overlap } from "./types.js";
import { toMs } from "./time.js";

/**
 * Find periods where more than `capacity` intervals are active at once.
 * Use it to catch double bookings before saving.
 */
export function findOverlaps(intervals: Interval[], capacity = 1): Overlap[] {
  type Edge = { at: number; index: number; open: boolean };
  const edges: Edge[] = [];

  intervals.forEach((iv, index) => {
    const start = toMs(iv.start);
    const end = toMs(iv.end);
    if (end <= start) return;
    edges.push({ at: start, index, open: true }, { at: end, index, open: false });
  });

  // Close before open at the same instant, so back-to-back bookings don't overlap.
  edges.sort((a, b) => a.at - b.at || Number(a.open) - Number(b.open));

  const active = new Set<number>();
  const out: Overlap[] = [];
  let current: Overlap | null = null;

  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    if (edge.open) active.add(edge.index);
    else active.delete(edge.index);

    // Apply every edge at this instant before deciding.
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
