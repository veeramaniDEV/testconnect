export function removePhoneFormat(value: string | null | undefined): string {
  return String(value ?? '').replace(/\D/g, '');
}