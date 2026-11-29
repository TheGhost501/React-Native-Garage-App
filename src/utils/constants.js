// Shared option lists. The Picker saves these exact strings to Firestore.
export const FUEL_TYPES = ['Petrol', 'Diesel', 'Hybrid', 'Electric', 'LPG'];

// Service records. Types: `value` is what Firestore stores (data model:
// 'maintenance' | 'repair' | 'inspection'), `label` is what the user sees,
// so a label can change without breaking old records.
export const RECORD_TYPES = [
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'repair', label: 'Repair' },
  { value: 'inspection', label: 'Inspection' },
];

// Shown as stored, like FUEL_TYPES.
export const RECORD_CATEGORIES = [
  'Oil change',
  'Tires',
  'Brakes',
  'Battery',
  'Filters',
  'Inspection',
  'Other',
];

// Shown after every cost (Bulgaria uses the euro since 1 Jan 2026).
// Amounts are stored as plain numbers, without a currency.
export const CURRENCY = '€';
