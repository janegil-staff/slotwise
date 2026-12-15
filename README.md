# slotwise

[![CI](https://github.com/janegil-staff/slotwise/actions/workflows/ci.yml/badge.svg)](https://github.com/janegil-staff/slotwise/actions/workflows/ci.yml) [![npm](https://img.shields.io/npm/v/slotwise)](https://www.npmjs.com/package/slotwise) [![license](https://img.shields.io/npm/l/slotwise)](./LICENSE)

**[Live demo →](https://janegil-staff.github.io/slotwise/)** Set opening hours and staff, click a slot to book it, and watch slotwise update.

**Time-zone aware booking slots for appointment, class and service apps.** Turn opening hours and existing bookings into the slots a customer can pick, with buffers, staff and double-booking checks. Zero dependencies.

- **Opening hours in local time.** Write `09:00–17:00` in `Europe/Oslo` and it stays right across daylight saving changes.
- **Real-world rules.** Date overrides for holidays, hours past midnight, lunch breaks, buffers, minimum notice, step size, start-time alignment and a daily cap.
- **Staff and rooms.** "Any available" slots across several resources, and fair auto-assignment of who gets each booking.
- **Safe on the server.** `isAvailable` and `findOverlaps` catch double bookings before you save.
- **Small and portable.** No dependencies, uses the built-in `Intl` API, ESM and CommonJS, full TypeScript types. Works in Node, browsers, React Native and edge runtimes.

## Install

```bash
npm install slotwise
```

## Quick start

```ts
// booking.ts
import { getSlots, groupByDay } from "slotwise";

const slots = getSlots({
  timeZone: "Europe/Oslo",
  weekly: {
    mon: [{ start: "09:00", end: "12:00" }, { start: "12:30", end: "17:00" }], // lunch break
    tue: [{ start: "09:00", end: "17:00" }],
    sat: [{ start: "10:00", end: "14:00" }],
  },
  overrides: {
    "2026-12-24": [],                                 // closed
    "2026-12-23": [{ start: "10:00", end: "14:00" }], // short day
  },
  from: new Date(),
  to: Date.now() + 14 * 24 * 60 * 60 * 1000, // next two weeks
  duration: 45,
  step: 15,
  bufferAfter: 15,
  minNotice: 120,
  busy: existingBookings, // [{ start, end }, ...]
});

const byDay = groupByDay(slots, "Europe/Oslo");
// { "2026-12-15": [{ start: Date, end: Date }, ...], ... }
```

CommonJS works too:

```js
// booking.js
const { getSlots } = require("slotwise");
```

## How it works

1. For every local date in the search window, slotwise takes the opening hours, or that date's override.
2. Each range is converted to real instants in the given time zone, so daylight saving changes are handled.
3. Candidate start times are laid out every `step` minutes, snapped to `align` marks if set.
4. A candidate is dropped if it doesn't fit before closing or inside `from`/`to`, starts sooner than `minNotice`, clashes with `capacity` or more busy intervals (buffers included), or falls on a day that has reached `maxPerDay`.

Dates can be passed as `Date` objects, ISO strings or epoch milliseconds. Slots always come back as `Date` objects.

## API

### `getSlots(options): Slot[]`

Every bookable slot in the search window, sorted by start time.

| Option | Type | Default | Description |
|---|---|---|---|
| `timeZone` | `string` | required | IANA zone the hours are written in, e.g. `"Europe/Oslo"` |
| `weekly` | `WeeklyHours` | required | `{ mon: [{ start: "09:00", end: "17:00" }] }`. A missing day means closed |
| `overrides` | `Record<"YYYY-MM-DD", TimeRange[]>` | `{}` | Replaces the weekly hours for that date. `[]` means closed |
| `from`, `to` | `Date \| string \| number` | required | Search window. Slots must fit fully inside it |
| `duration` | `number` | required | Slot length in minutes |
| `step` | `number` | `duration` | Minutes between candidate starts |
| `align` | `number` | none | Snap starts to multiples of this many minutes after local midnight (`15` → :00, :15, :30, :45) |
| `bufferBefore` | `number` | `0` | Free minutes kept before every booking, existing and new |
| `bufferAfter` | `number` | `0` | Free minutes kept after every booking, existing and new |
| `minNotice` | `number` | `0` | Minutes from `now` before a slot can start |
| `capacity` | `number` | `1` | Overlapping bookings allowed at once (classes, teams) |
| `maxPerDay` | `number` | none | Close a local day once it has this many bookings |
| `busy` | `{ start, end }[]` | `[]` | Existing bookings or blocked time |
| `now` | `Date \| string \| number` | `Date.now()` | Override the clock, handy in tests |

Times are `"HH:MM"` in 24-hour format. If `end` is earlier than or equal to `start`, the range runs past midnight: `{ start: "22:00", end: "02:00" }`.

`maxPerDay` counts every `busy` interval toward the local day it starts on. Leave blocked time out of `busy` if it shouldn't count, and close those hours with `overrides` instead.

### `isAvailable(options, start): boolean`

Checks a single start time with the same rules as `getSlots` (without `from`, `to` and `step`). Use it on the server right before saving a booking.

### `nextAvailable(options): Slot | null`

The first free slot at or after `from`, searching up to `maxDays` ahead (default `60`). Takes the same options as `getSlots`, without `to`. Returns `null` when nothing is free.

```ts
// next.ts
const first = nextAvailable({ timeZone: "Europe/Oslo", weekly, from: new Date(), duration: 30, busy });
```

### `getResourceSlots(resources, shared): ResourceSlot[]`

Slots where at least one resource (staff member, room, machine) is free, merged into one list. Each slot lists the free resources in `resourceIds`.

### `assignResource(resources, shared, start, strategy = "fewest"): string | null`

Picks a free resource for a booking that starts at `start`, or returns `null` if nobody is free.

- `"fewest"` (default): whoever has the fewest bookings that local day, which spreads the work. Ties go to the first in the list.
- `"first"`: the first free resource in list order, for a fixed priority.

### `findOverlaps(intervals, capacity = 1): Overlap[]`

Returns the periods where more than `capacity` intervals are active at once, with the indexes of the intervals involved. Back-to-back bookings (one ends exactly as the next starts) don't count.

```ts
// check.ts
const clashes = findOverlaps(allBookings);
if (clashes.length) console.warn("Double booked:", clashes);
```

### `groupByDay(slots, timeZone): Record<string, Slot[]>`

Groups slots by local date (`"YYYY-MM-DD"`), so a 00:30 Oslo slot lands on the right day even though it is 23:30 UTC the day before.

### `zonedToUtc(year, month, day, minutesOfDay, timeZone): number` / `localDateKey(ms, timeZone): string`

The time zone helpers used inside, exported in case you need them.

## Multiple staff or rooms

```ts
// staff.ts
import { getResourceSlots, assignResource } from "slotwise";

const staff = [
  { id: "anna", busy: annaBookings },
  { id: "ola", busy: olaBookings, maxPerDay: 6 },
  { id: "kari", weekly: { sat: [{ start: "10:00", end: "14:00" }] }, busy: kariBookings }, // own hours
];

const shared = {
  timeZone: "Europe/Oslo",
  weekly: { mon: [{ start: "09:00", end: "17:00" }] }, // default hours
  duration: 60,
  bufferAfter: 15,
};

// Show "any available" slots
const slots = getResourceSlots(staff, { ...shared, from, to });
// [{ start, end, resourceIds: ["anna", "ola"] }, ...]

// When the customer picks one, decide who gets it
const who = assignResource(staff, shared, chosenStart); // "anna" | "ola" | "kari" | null
```

Each resource can set its own `timeZone`, `weekly`, `overrides`, `capacity` and `maxPerDay`. Anything it leaves out comes from the shared options. `busy` is always per resource.

## Server-side booking pattern

Slots shown to a customer can go stale while they fill in the form. Check again when saving, inside the same transaction or lock as the insert:

```ts
// controllers/bookingController.ts
import { isAvailable } from "slotwise";

const busy = await Booking.find({ providerId, end: { $gt: start } });
if (!isAvailable({ ...provider.schedule, busy }, start)) {
  return res.status(409).json({ error: "Slot no longer available" });
}
await Booking.create({ providerId, start, end });
```

## TypeScript

All types are exported:

```ts
// types.ts
import type {
  SlotOptions, Slot, WeeklyHours, TimeRange, DateOverrides, Interval,
  Resource, ResourceSlot, SharedSlotOptions, AssignStrategy, NextAvailableOptions, Overlap,
} from "slotwise";
```

## Runtime support

Node 18+, modern browsers, React Native (Hermes with `Intl` time zone support) and edge runtimes. The only platform API used is `Intl.DateTimeFormat` with the `timeZone` option.

## Development

```bash
npm install
npm test            # vitest
npm run typecheck   # tsc
npm run build       # ESM + CJS + types into dist/
npm run demo:serve  # build and preview the live demo from docs/ (npm version rebuilds it too)
```

## Changelog

See [CHANGELOG.md](./CHANGELOG.md).

## License

MIT © Jan Egil Staff Øvretveit
