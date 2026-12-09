import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { MessageService, ConfirmationService } from 'primeng/api';
import { finalize } from 'rxjs';
import { MastersService } from '../../../../core/services/masters.service';
import { RoleTypeResponseDto, RoleTypeRequestDto } from '../../../../core/interface/masters.models';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { InputTextModule } from 'primeng/inputtext';
import { ToastModule } from 'primeng/toast';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { ButtonModule } from 'primeng/button';

@Component({
  selector: 'app-roletypes-addupdate',
  imports: [ReactiveFormsModule, InputTextModule, ButtonModule,
    ToggleSwitchModule, ToastModule, ConfirmDialogModule],
  providers: [MessageService, ConfirmationService],
  templateUrl: './roletypes-addupdate.html',
  styleUrl: './roletypes-addupdate.scss',
})
export class RoletypesAddupdate {
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  private readonly mastersService = inject(MastersService);
  private readonly messageService = inject(MessageService);
  private readonly confirmationService = inject(ConfirmationService);

  private readonly listUrl = '/app/connect/setting/masters/role-types';

  readonly isEditMode = signal(false);
  readonly isViewMode = signal(false);
  readonly isLoading = signal(false);
  readonly isSubmitting = signal(false);

  private roleId = 0;

  readonly roleTypeForm = this.fb.nonNullable.group({
    roleName: ['', Validators.required],
    active: true
  });

  ngOnInit(): void {
    const routePath = this.route.snapshot.routeConfig?.path ?? '';
    const isView = routePath.includes('/view/');
    const isEdit = routePath.includes('/edit/');

    this.isViewMode.set(isView);
    this.isEditMode.set(isEdit);

    if (!isView && !isEdit) {
      this.roleTypeForm.reset({
        roleName: '', active: true
      });
      return;
    }

    const idParam = this.route.snapshot.paramMap.get('roleId');
    const id = Number(idParam);

    if (idParam === null || !Number.isSafeInteger(id) || id <= 0) {
      this.showError('Invalid Role Type ID.');
      this.roleTypeForm.disable({ emitEvent: false });
      return;
    }

    this.roleId = id;
    this.loadRoleType();
  }

  private loadRoleType(): void {
    this.isLoading.set(true);
    this.roleTypeForm.disable({
      emitEvent: false
    });

    this.mastersService.getRoleTypeById(this.roleId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isLoading.set(false))
      )
      .subscribe({
        next: response => {
          if (response?.success === false || !response?.data) {
            this.showError(response?.message || 'Role Type details not found.');
            return;
          }
          this.patchRoleType(response.data);
          if (!this.isViewMode()) {
            this.roleTypeForm.enable({
              emitEvent: false
            });
          }
        },

        error: (error: HttpErrorResponse) => {
          this.showError(
            this.apiErrorMessage(error, 'Unable to load Role Type details.')
          );
        }
      });
  }

  private patchRoleType(role: RoleTypeResponseDto): void {
    this.roleTypeForm.patchValue({
      roleName: role.roleName ?? '',
      active: role.active === true || Number(role.active) === 1
    }, {
      emitEvent: false
    });

    this.roleTypeForm.markAsPristine();
  }

  getFieldError(field: 'roleName'): boolean {
    const control = this.roleTypeForm.controls[field];
    return (
      control.invalid &&
      (control.touched || control.dirty) &&
      !this.isViewMode()
    );
  }

  saveRoleType(): void {
    if (this.isViewMode() || this.isSubmitting() ||
      this.isLoading() || this.roleTypeForm.disabled
    ) {
      return;
    }

    this.roleTypeForm.markAllAsTouched();
    const values = this.roleTypeForm.getRawValue();
    const roleName = values.roleName.trim();

    if (!roleName) {
      this.roleTypeForm.controls.roleName.setErrors({
        required: true
      });

      this.showMessage('warn', 'Validation Required', 'Role Name is required.');
      return;
    }

    if (this.roleTypeForm.invalid) {
      this.showMessage('warn', 'Validation Required', 'Please complete the required fields.');
      return;
    }

    const payload: RoleTypeRequestDto = {
      roleId: this.isEditMode() ? this.roleId : 0,
      roleName: roleName,
      active: values.active ? true : false
    };

    this.isSubmitting.set(true);
    this.mastersService.saveRoleType(payload)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isSubmitting.set(false))
      )
      .subscribe({
        next: response => {
          if (response?.success === false || response?.data === false) {
            this.showError(response?.message || 'Unable to save Role Type.');
            return;
          }

          this.showMessage('success', 'Success',
            response?.message ||
            (this.isEditMode()
              ? 'Role Type updated successfully.'
              : 'Role Type created successfully.')
          );
          this.navigateToList();
        },

        error: (error: HttpErrorResponse) => {
          const message = this.apiErrorMessage(
            error, 'Unable to save Role Type.'
          );

          if (error.status === 409) {
            this.showMessage('warn', 'Duplicate Record', message);
            return;
          }
          this.showError(message);
        }
      });
  }

  confirmDelete(): void {
    if (this.roleId <= 0 || this.isLoading() || this.isSubmitting()
    ) {
      return;
    }

    this.confirmationService.confirm({
      header: 'Delete Role Type',
      message:
        'Are you sure you want to delete this Role Type?',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Yes, Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        this.deleteRoleType();
      }
    });
  }

  private deleteRoleType(): void {
    if (this.roleId <= 0 || this.isSubmitting()
    ) {
      return;
    }

    this.isSubmitting.set(true);
    this.mastersService.deleteRoleType(this.roleId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isSubmitting.set(false))
      )
      .subscribe({
        next: response => {
          if (response?.success === false || response?.data === false
          ) {
            this.showError(response?.message || 'Unable to delete Role Type.');
            return;
          }
          this.showMessage('success', 'Success', response?.message || 'Role Type deleted successfully.');
          this.navigateToList();
        },

        error: (error: HttpErrorResponse) => {
          const message = this.apiErrorMessage(error, 'Unable to delete Role Type.');
          if (error.status === 409) {
            this.showMessage('warn', 'Unable to Delete', message);
            return;
          }
          this.showError(message);
        }
      });
  }

  private apiErrorMessage(error: HttpErrorResponse, fallback: string): string {
    const detail =
      error.error?.message ??
      error.error?.title;

    if (typeof detail === 'string' && detail.trim()
    ) {
      return detail;
    }

    if (error.status === 0) {
      return 'Unable to connect to the API.';
    }
    return fallback;
  }

  private showError(detail: string): void {
    this.showMessage('error', 'Error', detail);
  }

  private showMessage(severity: 'success' | 'warn' | 'error',
    summary: string, detail: string): void {
    this.messageService.add({
      severity, summary,
      detail, life: 1000
    });
  }

  private navigateToList(): void {
      void this.router.navigateByUrl(this.listUrl);
  }

  cancel(): void {
    void this.router.navigateByUrl(this.listUrl);
  }
}