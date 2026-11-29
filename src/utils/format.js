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

// 'maintenance' → "Maintenance". Firestore stores the code; this shows the label.
// Falls back to the raw value (a doc edited by hand).
export const formatRecordType = (v) => RECORD_TYPES.find((t) => t.value === v)?.label ?? v ?? '';
