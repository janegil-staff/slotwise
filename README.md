# slotwise

[![CI](https://github.com/janegil-staff/slotwise/actions/workflows/ci.yml/badge.svg)](https://github.com/janegil-staff/slotwise/actions/workflows/ci.yml) [![npm](https://img.shields.io/npm/v/slotwise)](https://www.npmjs.com/package/slotwise)

**[Live demo →](https://janegil-staff.github.io/slotwise/)**

Time-zone aware booking slots for appointment, class and service apps, with multi-staff support. Zero dependencies.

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
| `bufferBefore`, `bufferAfter` | `number` | `0` | Free minutes kept before and after every booking, existing and new |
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

### `nextAvailable(options): Slot | null`

The first free slot at or after `from`, searching up to `maxDays` ahead (default 60). Same options as `getSlots`, without `to`.

```ts
const first = nextAvailable({ timeZone: "Europe/Oslo", weekly, from: new Date(), duration: 30, busy });
```

### Extra options: `align` and `maxPerDay`

- `align: 15` snaps start times to :00, :15, :30 and :45 even when hours start at 09:10.
- `maxPerDay: 6` closes a day once it has 6 bookings. Every `busy` interval counts toward the local day it starts on, so leave out blocked time you don't want counted.

## Multiple staff or rooms

```ts
import { getResourceSlots, assignResource } from "slotwise";

const staff = [
  { id: "anna", busy: annaBookings },
  { id: "ola", weekly: { sat: [{ start: "10:00", end: "14:00" }] }, busy: olaBookings },
];

// "Any available" slots, with who is free for each
const slots = getResourceSlots(staff, {
  timeZone: "Europe/Oslo",
  weekly: { mon: [{ start: "09:00", end: "17:00" }] }, // default hours
  from, to, duration: 60,
});
// [{ start, end, resourceIds: ["anna", "ola"] }, ...]

// On booking: pick who gets it
const who = assignResource(staff, { timeZone: "Europe/Oslo", weekly, duration: 60 }, chosenStart);
// "fewest" (default) spreads work by picking whoever has fewest bookings that day; "first" keeps input order
```

Each resource can override `timeZone`, `weekly`, `overrides`, `capacity` and `maxPerDay`. `busy` is always per resource.

## Server-side booking pattern

```ts
// Check again inside the same transaction that saves the booking.
if (!isAvailable({ ...providerSettings, busy: await loadBookings(providerId) }, requestedStart)) {
  throw new Error("Slot no longer available");
}
```

## License

MIT © Jan Egil Staff Øvretveit
