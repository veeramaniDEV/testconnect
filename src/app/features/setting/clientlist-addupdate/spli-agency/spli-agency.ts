import { Component, DestroyRef, ViewChild, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { ToastModule } from 'primeng/toast';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ConfirmationService, MessageService } from 'primeng/api';
import { environment } from '../../../../../environments/environment';
import { SpliAgencyGridRecord, SaveSpliAgencyRequest } from '../../../../core/interface/client/client.models';
import { SpliAgencyService } from '../../../../core/services/client.service';
import { GlobalTable, GridActionEvent } from '../../../../shared/components/global-table/global-table';

@Component({
  selector: 'app-spli-agency',
  standalone: true,
  imports: [ReactiveFormsModule, GlobalTable, ButtonModule, InputTextModule, ToastModule, ConfirmDialogModule],
  providers: [ConfirmationService, MessageService],
  templateUrl: './spli-agency.html',
  styleUrl: './spli-agency.scss'
})

export class SpliAgency {
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(SpliAgencyService);
  private readonly messages = inject(MessageService);
  private readonly confirmations = inject(ConfirmationService);
  private readonly destroyRef = inject(DestroyRef);

  // ==================== State ====================
  @ViewChild(GlobalTable) grid?: GlobalTable<SpliAgencyGridRecord>;

  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly isDeleting = signal(false);
  readonly submitted = signal(false);
  readonly editAgencyId = signal<number | null>(null);

  readonly endpoint = `${environment.apiBaseUrl}/api/Agency/grid`;

  readonly agencyForm = this.fb.group({
    agencyName: ['', [Validators.required, Validators.maxLength(250)]]
  });

  get isEditMode(): boolean {
    return this.editAgencyId() !== null;
  }

  // ==================== Grid Actions ====================
  onAction(event: GridActionEvent<SpliAgencyGridRecord>): void {
    const row = event.row;

    switch (event.method) {
      case 'editAgency':
      case 'edit':
        this.editAgency(row);
        break;

      case 'deleteAgency':
      case 'delete':
        this.deleteAgency(row);
        break;

      default:
        this.messages.add({
          severity: 'warn',
          summary: 'Action Not Configured',
          detail: `No handler configured for ${event.method}.`,
          life: 3000
        });
        break;
    }
  }

  private getAgencyId(row: SpliAgencyGridRecord): number | null {
    const id = Number(row['agencyId'] ?? row['agencyID'] ?? row['AgencyID'] ?? row['id']);

    if (Number.isSafeInteger(id) && id > 0) return id;

    this.messages.add({
      severity: 'warn',
      summary: 'Invalid Agency',
      detail: 'Agency ID is unavailable.',
      life: 3000
    });

    return null;
  }

  // ==================== Add / Reset ====================
  addAgency(): void {
    this.resetForm();
  }

  resetForm(): void {
    if (this.isSaving() || this.isLoading()) return;

    this.editAgencyId.set(null);
    this.submitted.set(false);
    this.agencyForm.reset({ agencyName: '' });
    this.agencyForm.markAsPristine();
    this.agencyForm.markAsUntouched();
  }

  // ==================== Edit Agency ====================
  editAgency(row: SpliAgencyGridRecord): void {
    const agencyId = this.getAgencyId(row);
    if (agencyId === null || this.isLoading() || this.isSaving()) return;

    this.isLoading.set(true);

    this.api.getById(agencyId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isLoading.set(false))
      )
      .subscribe({
        next: agency => {
          this.editAgencyId.set(agencyId);
          this.agencyForm.patchValue({ agencyName: agency.agencyName });
          this.agencyForm.markAsPristine();
          this.agencyForm.markAsUntouched();
          this.submitted.set(false);
        },
        error: error => this.showError('Unable to Load Agency', error)
      });
  }

  // ==================== Add / Update Agency ====================
  saveAgency(): void {
    if (this.isSaving() || this.isLoading()) return;

    this.submitted.set(true);
    this.agencyForm.markAllAsTouched();

    if (this.agencyForm.invalid) return;

    const request: SaveSpliAgencyRequest = {
      agencyId: this.editAgencyId() ?? 0,
      agencyName: this.agencyForm.controls.agencyName.value?.trim() ?? ''
    };

    if (!request.agencyName) {
      this.agencyForm.controls.agencyName.setErrors({ required: true });
      return;
    }

    const isUpdate = this.isEditMode;
    this.isSaving.set(true);

    this.api.save(request)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isSaving.set(false))
      )
      .subscribe({
        next: response => {
          if (response?.success === false) {
            this.messages.add({
              severity: 'error',
              summary: 'Save Failed',
              detail: response.message || 'Unable to save Agency.',
              life: 3000
            });
            return;
          }

          this.messages.add({
            severity: 'success',
            summary: 'Success',
            detail: isUpdate ? 'Agency updated successfully.' : 'Agency added successfully.',
            life: 3000
          });

          this.editAgencyId.set(null);
          this.agencyForm.reset({ agencyName: '' });
          this.submitted.set(false);
          this.grid?.reload();
        },
        error: error => this.showError('Unable to Save Agency', error)
      });
  }

  // ==================== Soft Delete Agency ====================
  deleteAgency(row: SpliAgencyGridRecord): void {
    const agencyId = this.getAgencyId(row);
    if (agencyId === null || this.isDeleting()) return;

    this.confirmations.confirm({
      header: 'Delete Confirmation',
      message: 'Are you sure you want to delete this Agency?',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        this.isDeleting.set(true);

        this.api.delete(agencyId)
          .pipe(
            takeUntilDestroyed(this.destroyRef),
            finalize(() => this.isDeleting.set(false))
          )
          .subscribe({
            next: response => {
              if (response?.success === false) {
                this.messages.add({
                  severity: 'error',
                  summary: 'Delete Failed',
                  detail: response.message || 'Unable to delete Agency.',
                  life: 3000
                });
                return;
              }

              this.messages.add({
                severity: 'success',
                summary: 'Deleted',
                detail: 'Agency deleted successfully.',
                life: 3000
              });

              if (this.editAgencyId() === agencyId) {
                this.editAgencyId.set(null);
                this.agencyForm.reset({ agencyName: '' });
                this.submitted.set(false);
              }

              this.grid?.reload();
            },
            error: error => this.showError('Unable to Delete Agency', error)
          });
      }
    });
  }

  // ==================== Excel Export ====================
  async exportExcel(): Promise<void> {
    try {
      await this.grid?.exportExcel();
    } catch {
      this.messages.add({
        severity: 'error',
        summary: 'Export Failed',
        detail: 'Unable to export Agency records.',
        life: 3000
      });
    }
  }

  // ==================== Validation / Error ====================
  getFieldError(): boolean {
    const control = this.agencyForm.controls.agencyName;
    return control.invalid && (control.touched || this.submitted());
  }

  private showError(summary: string, error: unknown): void {
    const detail = error instanceof HttpErrorResponse
      ? (typeof error.error?.message === 'string' ? error.error.message : error.message)
      : error instanceof Error ? error.message : 'Please try again.';

    this.messages.add({
      severity: 'error',
      summary,
      detail,
      life: 5000
    });
  }
}
