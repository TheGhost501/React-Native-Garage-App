import { CURRENCY, RECORD_TYPES } from './constants';

// Display helpers shared by screens. Pure functions, no React.
// The one place that decides how numbers look, so a future unit or currency
// setting only changes these functions.

// Date → the device's local date format (e.g. 29.11.2026). Empty for null.
export const formatDate = (d) => (d ? d.toLocaleDateString() : '');

// 120000 → "120,000 km". Empty if missing (a doc edited by hand may lack it).
export const formatMileage = (n) => (typeof n === 'number' ? `${n.toLocaleString()} km` : '');

// 45.9 → "45.90 €". Empty for null (cost is optional).
export const formatCost = (n) =>
  typeof n === 'number'
    ? `${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${CURRENCY}`
    : '';

// Days until the due date → "due today", "tomorrow", "in 12 days", "3 days overdue". Empty if none.
export function formatDaysLeft(days) {
  if (typeof days !== 'number') return '';
  if (days === 0) return 'due today';
  if (days === 1) return 'tomorrow';
  if (days > 1) return `in ${days} days`;
  return days === -1 ? '1 day overdue' : `${-days} days overdue`;
}

// km until the target → "500 km left", "mileage reached", "200 km over". Empty if none.
export function formatKmLeft(km) {
  if (typeof km !== 'number') return '';
  if (km === 0) return 'mileage reached';
  return km > 0 ? `${formatMileage(km)} left` : `${formatMileage(-km)} over`;
}

// 'maintenance' → "Maintenance". Firestore stores the code; this shows the label.
// Falls back to the raw value (a doc edited by hand).
export const formatRecordType = (v) => RECORD_TYPES.find((t) => t.value === v)?.label ?? v ?? '';
