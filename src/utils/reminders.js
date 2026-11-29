// Which service reminders count. Pure functions, no Firebase: the record
// service uses them to set the vehicle's next service, and screens use them
// to list every active reminder.
//
// Rule: per category, only the NEWEST service counts (redoing an oil change
// replaces the old oil reminder, even if the new one sets no reminder).
// Of those, the ones with a reminder are active; the earliest due date wins.

// a is newer than b: later service date; same date → created later.
// A record that isn't saved yet has no createdAt, so it counts as the newest.
const isNewer = (a, b) =>
  a.date - b.date || (a.createdAt ?? Infinity) - (b.createdAt ?? Infinity);

// Every active reminder, soonest due first. `records` use JS Dates (as the services return them).
export function getActiveReminders(records) {
  const newest = new Map(); // category → newest record of that category
  for (const r of records) {
    const cur = newest.get(r.category);
    if (!cur || isNewer(r, cur) > 0) newest.set(r.category, r);
  }
  return [...newest.values()]
    .filter((r) => r.setsReminder && r.nextDueDate)
    .sort((a, b) => a.nextDueDate - b.nextDueDate);
}

// The one the vehicle shows (status badge, Upcoming tab), or null.
export const pickReminder = (records) => getActiveReminders(records)[0] ?? null;
