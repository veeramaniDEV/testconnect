
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { InputTextModule } from 'primeng/inputtext';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';
import { environment } from '../../../../../environments/environment';
import { CryptoService } from '../../../../core/security/crypto.service';
import { SessionStateService } from '../../../../core/services/session-state.service';
import { Router } from '@angular/router';
import { ApiResponse } from '../../../../core/auth/models/api-response.model';


interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

function passwordMatchValidator(control: AbstractControl): ValidationErrors | null {
  const newPassword = control.get('newPassword')?.value;
  const confirmPassword = control.get('confirmPassword')?.value;

  if (!newPassword || !confirmPassword) return null;

  return newPassword === confirmPassword
    ? null
    : { passwordMismatch: true };
}

@Component({
  selector: 'app-change-password',
  standalone: true,
  imports: [ReactiveFormsModule, InputTextModule, ToastModule],
  providers: [MessageService],
  templateUrl: './change-password.html',
  styleUrl: './change-password.scss'
})

export class ChangePassword {
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly messageService = inject(MessageService);
  private readonly cryptoService = inject(CryptoService);
  private readonly sessionState = inject(SessionStateService);

  private readonly apiUrl = `${environment.apiBaseUrl}/api/auth/passwordChange`;
  private readonly router = inject(Router);
  readonly isCompleted = signal(false);

  readonly isSubmitting = signal(false);
  readonly showCurrentPassword = signal(false);
  readonly showNewPassword = signal(false);
  readonly showConfirmPassword = signal(false);

  readonly passwordForm = this.fb.nonNullable.group({
    currentPassword: ['', Validators.required],
    newPassword: ['', [
      Validators.required,
      Validators.minLength(8),
      Validators.pattern(/^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/)
    ]],
    confirmPassword: ['', Validators.required]
  }, {
    validators: passwordMatchValidator
  });

  get currentPassword() {
    return this.passwordForm.controls.currentPassword;
  }

  get newPassword() {
    return this.passwordForm.controls.newPassword;
  }

  get confirmPassword() {
    return this.passwordForm.controls.confirmPassword;
  }

  toggleCurrentPassword(): void {
    this.showCurrentPassword.update(value => !value);
  }

  toggleNewPassword(): void {
    this.showNewPassword.update(value => !value);
  }

  toggleConfirmPassword(): void {
    this.showConfirmPassword.update(value => !value);
  }

  // Change Password API
  changePassword(): void {
    if (this.isSubmitting()) return;

    this.passwordForm.markAllAsTouched();

    if (this.passwordForm.invalid) {
      this.showMessage(
        'warn',
        'Validation Required',
        'Please enter valid details and matching passwords.'
      );
      return;
    }

    const form = this.passwordForm.getRawValue();

    if (form.currentPassword === form.newPassword) {
      this.newPassword.setErrors({ samePassword: true });

      this.showMessage(
        'warn',
        'Invalid New Password',
        'New password must be different from your current password.'
      );
      return;
    }

    const accessToken = this.sessionState.accessToken();

    if (!accessToken) {
      this.showMessage(
        'error',
        'Session Expired',
        'Your authentication session is unavailable. Please sign in again.'
      );
      return;
    }

    let request: ChangePasswordRequest;

    try {
      // Legacy DES encryption compatibility
      request = {
        currentPassword: this.cryptoService.encryptPassword(form.currentPassword),
        newPassword: this.cryptoService.encryptPassword(form.newPassword),
        confirmPassword: this.cryptoService.encryptPassword(form.confirmPassword)
      };
    } catch {
      this.showMessage(
        'error',
        'Encryption Failed',
        'Unable to prepare the password change request.'
      );
      return;
    }

    // Current interceptor excludes /api/auth/ endpoints
    const headers = new HttpHeaders({
      Authorization: `Bearer ${accessToken}`
    });

    this.isSubmitting.set(true);

    this.http.put<ApiResponse>(
      this.apiUrl,
      request,
      { headers }
    )
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isSubmitting.set(false))
      )
      .subscribe({
        next: response => {
          if (!response?.success || response.data === false) {
            this.showMessage(
              'error',
              'Password Change Failed',
              response?.message || 'Unable to change password.'
            );
            return;
          }

          this.isCompleted.set(true);
          this.passwordForm.reset();

          this.showCurrentPassword.set(false);
          this.showNewPassword.set(false);
          this.showConfirmPassword.set(false);

          this.showMessage(
            'success',
            'Password Updated',
            response.message || 'Your password has been changed successfully.'
          );

          // Navigate to Login after displaying success Toast for 3 seconds
          setTimeout(() => {
            this.sessionState.clearSession();

            void this.router.navigateByUrl('/login', {
              replaceUrl: true
            });
          }, 1000);
        },
        error: (error: HttpErrorResponse) => {
          this.showMessage(
            'error',
            'Password Change Failed',
            this.getErrorMessage(error)
          );
        }
      });
  }

  private getErrorMessage(error: HttpErrorResponse): string {
    if (error.status === 0) {
      return 'Unable to connect to the API.';
    }

    if (error.status === 401) {
      return 'Your session has expired. Please sign in again.';
    }

    if (error.status === 403) {
      return 'You do not have permission to change this password.';
    }

    if (error.status === 429) {
      return 'Too many attempts. Please try again later.';
    }

    const message = error.error?.message;

    return typeof message === 'string' && message.trim()
      ? message
      : 'Unable to change password. Please try again.';
  }

  private showMessage(
    severity: 'success' | 'info' | 'warn' | 'error',
    summary: string,
    detail: string
  ): void {
    this.messageService.add({
      severity,
      summary,
      detail,
      life: 1000
    });
  }
}
