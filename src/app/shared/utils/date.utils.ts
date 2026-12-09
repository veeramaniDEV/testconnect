// Converts an API date string (YYYY-MM-DD) to a Date object for PrimeNG DatePicker.
export function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;

  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) return null;

  const date = new Date(year, month - 1, day);

  return date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
    ? date
    : null;
}

// Converts a Date object to YYYY-MM-DD format for API requests.
export function formatDate(value: Date | null): string | null {
  if (!value || Number.isNaN(value.getTime())) return null;

  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}