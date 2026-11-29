// Display helpers shared by screens. Pure functions, no React.

// Date → the device's local date format (e.g. 29.11.2026). Empty for null.
export const formatDate = (d) => (d ? d.toLocaleDateString() : '');
