import { Component, DestroyRef, ViewChild, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { finalize } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ButtonModule } from 'primeng/button';
import { ToastModule } from 'primeng/toast';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { TooltipModule } from 'primeng/tooltip';
import { ConfirmationService, MessageService } from 'primeng/api';
import { environment } from '../../../../../environments/environment';
import { GlobalTable, GridActionEvent, DropdownResolver } from '../../../../shared/components/global-table/global-table';
import { CapaRecord } from '../../../../core/interface/capa.models';
import { CapaApiService } from '../../../../core/services/capa.service';

@Component({
  selector: 'app-capa-tracker',
  standalone: true,
  imports: [GlobalTable, ButtonModule, ToastModule, ConfirmDialogModule, TooltipModule],
  providers: [ConfirmationService, MessageService],
  templateUrl: './capa-tracker.html',
  styleUrl: './capa-tracker.scss'
})

export class CapaTracker {
  private readonly router = inject(Router);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly api = inject(CapaApiService);
  private readonly destroyRef = inject(DestroyRef);

  @ViewChild(GlobalTable) grid?: GlobalTable<CapaRecord>;
  readonly isDeleting = signal(false);
  readonly endpoint = `${environment.apiBaseUrl}/api/CAPALog/grid`;
  readonly dropdownResolvers: Record<string, DropdownResolver> = {
    getCAPAStatusList: () => this.getStatusList()
  };

  // ==================== Grid ====================
  getStatusList() {
    return [
      { value: '', label: 'All Statuses' },
      { value: 'Open', label: 'Open' },
      { value: 'Waiting for Clarification', label: 'Waiting for Clarification' },
      { value: 'Closed', label: 'Closed' }
    ];
  }

  onAction(event: GridActionEvent<Record<string, any>>): void {
    const row = event.row as CapaRecord;
    switch (event.method) {
      case 'viewCapa':
      case 'viewCAPA':
        this.viewCapa(row);
        break;
      case 'editCapa':
      case 'editCAPA':
        this.editCapa(row);
        break;
      case 'deleteCapa':
      case 'deleteCAPA':
        this.deleteCapa(row);
        break;
      default:
        this.messageService.add({ severity: 'warn', summary: 'Action Not Configured', detail: `No handler is configured for ${event.method}.`, life: 1000 });
    }
  }

  private getCapaId(row: CapaRecord): number | null {
    // The supplied grid screenshot shows 'capaid'; other APIs may return 'capaId'.
    const id = Number(row['capaId'] ?? row['capaid'] ?? row['id']);
    if (Number.isSafeInteger(id) && id > 0) return id;
    this.messageService.add({ severity: 'warn', summary: 'Invalid CAPA', detail: 'CAPA record ID is unavailable.' });
    return null;
  }

  // ==================== Add / Edit / View ====================
  addCapa(): void {
    void this.router.navigate(['/app/connect/capa-tracker/add-update'], { queryParams: { mode: 'add' } });
  }

  editCapa(row: CapaRecord): void {
    const id = this.getCapaId(row);
    if (id === null) return;
    void this.router.navigate(['/app/connect/capa-tracker/add-update'], { queryParams: { mode: 'edit', id } });
  }

  viewCapa(row: CapaRecord): void {
    const id = this.getCapaId(row);
    if (id === null) return;
    void this.router.navigate(['/app/connect/capa-tracker/add-update'], { queryParams: { mode: 'view', id } });
  }

  // ==================== Delete CAPA ====================
  deleteCapa(row: CapaRecord): void {
    const capaId = this.getCapaId(row);
    if (capaId === null || this.isDeleting()) return;

    this.confirmationService.confirm({
      header: 'Delete Confirmation',
      message: 'Are you sure you want to delete this CAPA record?',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        this.isDeleting.set(true);

        this.api.delete(capaId)
          .pipe(
            takeUntilDestroyed(this.destroyRef),
            finalize(() => this.isDeleting.set(false))
          )
          .subscribe({
            next: response => {
              if (response && typeof response === 'object' && 'success' in response && response.success === false) {
                const message = 'message' in response && typeof response.message === 'string'
                  ? response.message
                  : 'Unable to delete CAPA.';

                this.messageService.add({
                  severity: 'error',
                  summary: 'Delete Failed',
                  detail: message,
                  life: 3000
                });
                return;
              }

              this.messageService.add({
                severity: 'success',
                summary: 'Success',
                detail: 'CAPA deleted successfully.',
                life: 3000
              });

              // Trigger GET /api/CAPALog/grid after successful DELETE
              this.grid?.reload();
            },
            error: (error: HttpErrorResponse) => {
              this.messageService.add({
                severity: 'error',
                summary: 'Delete Failed',
                detail: error.error?.message || 'Unable to delete CAPA.',
                life: 3000
              });
            }
          });
      }
    });
  }

  // ==================== Export ====================
  async exportExcel(): Promise<void> {
    try {
      await this.grid?.exportExcel();
    } catch {
      this.messageService.add({ severity: 'error', summary: 'Export Failed', detail: 'Unable to export CAPA logs to Excel.', life: 1000 });
    }
  }
}
