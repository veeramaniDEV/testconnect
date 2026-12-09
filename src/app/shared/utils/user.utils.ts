export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export function getFullName(firstName: string, lastName: string): string {
  return `${firstName} ${lastName}`.trim();
}