import { MessageService } from 'primeng/api';

export type NotificationSeverity = 'success' | 'warn' | 'error' | 'info';

// Displays reusable PrimeNG Toast notifications with configurable severity and duration.
export function showMessage(
  messageService: MessageService,
  severity: NotificationSeverity,
  summary: string,
  detail: string,
  life = 1000
): void {
  messageService.add({
    severity,
    summary,
    detail,
    life
  });
}