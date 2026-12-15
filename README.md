# slotwise

[![CI](https://github.com/janegil-staff/slotwise/actions/workflows/ci.yml/badge.svg)](https://github.com/janegil-staff/slotwise/actions/workflows/ci.yml) [![npm](https://img.shields.io/npm/v/slotwise)](https://www.npmjs.com/package/slotwise)

Time-zone aware booking slots for appointment, class and service apps. Zero dependencies.

- Weekly opening hours written in local time, with date overrides (holidays, special hours)
- Correct across daylight saving changes, plus hours that run past midnight
- Buffers before and after bookings, minimum notice, step size
- Capacity for classes or teams (more than one booking at once)
- Double-booking checks with `findOverlaps`

```bash
npm install slotwise
```

## Quick start

```ts
import { getSlots, groupByDay } from "slotwise";

const slots = getSlots({
  timeZone: "Europe/Oslo",
  weekly: {
    mon: [{ start: "09:00", end: "12:00" }, { start: "13:00", end: "17:00" }],
    tue: [{ start: "09:00", end: "17:00" }],
  },
  overrides: {
    "2026-12-24": [],                                // closed
    "2026-12-23": [{ start: "10:00", end: "14:00" }], // short day
  },
  from: new Date(),
  to: Date.now() + 14 * 24 * 60 * 60 * 1000,
  duration: 45,
  step: 15,
  bufferAfter: 15,
  minNotice: 120,
  busy: existingBookings, // [{ start, end }]
});

const byDay = groupByDay(slots, "Europe/Oslo");
// { "2026-12-15": [{ start: Date, end: Date }, ...], ... }
```

## API

### `getSlots(options): Slot[]`

| Option | Type | Default | |
|---|---|---|---|
| `timeZone` | `string` | required | IANA zone the hours are written in |
| `weekly` | `WeeklyHours` | required | `{ mon: [{ start: "09:00", end: "17:00" }] }`. Missing day = closed |
| `overrides` | `Record<"YYYY-MM-DD", TimeRange[]>` | `{}` | Replaces the weekly hours for that date. `[]` = closed |
| `from`, `to` | `Date \| string \| number` | required | Search window. Slots must fit fully inside it |
| `duration` | `number` | required | Slot length in minutes |
| `step` | `number` | `duration` | Minutes between candidate starts |
| `bufferBefore`, `bufferAfter` | `number` | `0` | Free minutes required around a slot |
| `minNotice` | `number` | `0` | Minutes from `now` before a slot can start |
| `capacity` | `number` | `1` | Overlapping bookings allowed at once |
| `busy` | `{ start, end }[]` | `[]` | Existing bookings or blocked time |
| `now` | `Date \| string \| number` | `Date.now()` | Override the clock (tests) |

If `end` is earlier than or equal to `start` in a range, the range runs past midnight (`{ start: "22:00", end: "02:00" }`).

### `isAvailable(options, start): boolean`

Checks one start time using the same rules. Use it on the server before saving a booking.

### `findOverlaps(intervals, capacity = 1): Overlap[]`

Returns the periods where more than `capacity` intervals are active, with the indexes of the intervals involved. Back-to-back bookings don't count as overlapping.

### `groupByDay(slots, timeZone)`

Groups slots by local date, so a 00:30 Oslo slot lands on the right day.

### `zonedToUtc(year, month, day, minutesOfDay, timeZone)` / `localDateKey(ms, timeZone)`

The time zone helpers used inside, exported in case you need them.

## Server-side booking pattern

```ts
// Check again inside the same transaction that saves the booking.
if (!isAvailable({ ...providerSettings, busy: await loadBookings(providerId) }, requestedStart)) {
  throw new Error("Slot no longer available");
}
```

## License

MIT © Jan Egil Staff Øvretveit
