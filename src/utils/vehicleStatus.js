import { startOfDay } from './validators';

// Service status of a vehicle, from its three nextService* fields.
// Pure: no Firebase, no React. Computed at render time from `now`, never
// stored, because it changes every day without any write.

export const STATUS = { OVERDUE: 'overdue', DUE_SOON: 'dueSoon', OK: 'ok', NONE: 'none' };
export const STATUS_ORDER = { overdue: 0, dueSoon: 1, ok: 2, none: 3 }; // Upcoming sort: most urgent first

const DAY = 24 * 60 * 60 * 1000;
const SOON_DAYS = 30;
const SOON_KM = 1000;

// → { status, daysLeft, kmLeft }. daysLeft / kmLeft are null when that part of
// the reminder is missing; negative = overdue by that much.
// Due today / at exactly the target km = Due soon; past it = Overdue.
export function getVehicleStatus(vehicle, now = new Date()) {
  const { nextServiceDate, nextServiceMileage, currentMileage } = vehicle;

  // Whole days, midnight to midnight: the date picker keeps a time of day, so a
  // millisecond compare would flip to Overdue at a random hour on the due day.
  // Math.round: a daylight-saving change makes one "day" 23 or 25 hours.
  const daysLeft = nextServiceDate
    ? Math.round((startOfDay(nextServiceDate) - startOfDay(now)) / DAY)
    : null;

  // Both must be numbers: a vehicle edited by hand in the console may lack either.
  const kmLeft =
    typeof nextServiceMileage === 'number' && typeof currentMileage === 'number'
      ? nextServiceMileage - currentMileage
      : null;

  // Explicit null checks: in JS, null < 0 is false but null <= 30 is TRUE
  // (null becomes 0), so a km-only reminder would always look "due soon".
  const hasDate = daysLeft !== null;
  const hasKm = kmLeft !== null;

  let status;
  if (!hasDate && !hasKm) status = STATUS.NONE;
  else if ((hasDate && daysLeft < 0) || (hasKm && kmLeft < 0)) status = STATUS.OVERDUE;
  else if ((hasDate && daysLeft <= SOON_DAYS) || (hasKm && kmLeft <= SOON_KM)) status = STATUS.DUE_SOON;
  else status = STATUS.OK;

  return { status, daysLeft, kmLeft };
}
