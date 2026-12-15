# Changelog

## 0.2.1 — 2026-12-15

- Fix: `bufferAfter` and `bufferBefore` now also apply around existing bookings. Before, a slot could start right after a booking even with a buffer set.
- Interactive demo at https://janegil-staff.github.io/slotwise/


## 0.2.0 — 2026-12-15

- `getResourceSlots`: "any available" slots across staff, rooms or machines, listing who is free
- `assignResource`: pick a free resource for a booking ("fewest" bookings that day, or "first")
- `nextAvailable`: first free slot without a date range
- `align` option: snap start times to clean marks
- `maxPerDay` option: cap bookings per local day

## 0.1.0 — 2026-12-15

First release.

- `getSlots` with weekly hours, date overrides, DST-safe time zones, overnight ranges, step, buffers, minimum notice, capacity and busy intervals
- `isAvailable` for checking a single start time on the server
- `findOverlaps` for double-booking detection
- `groupByDay`, `zonedToUtc` and `localDateKey` helpers
