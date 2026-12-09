
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { InputTextModule } from 'primeng/inputtext';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';
import { environment } from '../../../../environments/environment';
import { PasswordRecoveryStateService } from '../../../core/services/password-recovery.service';
import { CryptoService } from '../../../core/security/crypto.service';
import { PasswordSetRequest, PasswordSetResponse } from '../../../core/interface/password-recovery.models';


function passwordMatchValidator(control: AbstractControl): ValidationErrors | null {
  const password = control.get('newPassword')?.value;
  const confirmPassword = control.get('confirmPassword')?.value;

  if (!password || !confirmPassword) return null;

  return password === confirmPassword ? null : { passwordMismatch: true };
}

@Component({
  selector: 'app-forgotpassword',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, InputTextModule, ToastModule],
  providers: [MessageService],
  templateUrl: './forgotpassword.html',
  styleUrl: './forgotpassword.scss'
})
export class Forgotpassword {
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly messageService = inject(MessageService);
  private readonly recoveryState = inject(PasswordRecoveryStateService);
  private readonly cryptoService = inject(CryptoService);

  private readonly apiUrl = `${environment.apiBaseUrl}/api/auth/passwordSet`;

  readonly isSubmitting = signal(false);
  readonly showNewPassword = signal(false);
  readonly showConfirmPassword = signal(false);

  readonly forgotForm = this.fb.nonNullable.group({
    email: ['', Validators.required],
    newPassword: [
      '',
      [
        Validators.required,
        Validators.minLength(8),
        Validators.pattern(/^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/)
      ]
    ],
    confirmPassword: ['', Validators.required]
  }, {
    validators: passwordMatchValidator
  });

  get email() {
    return this.forgotForm.controls.email;
  }

  get newPassword() {
    return this.forgotForm.controls.newPassword;
  }

  get confirmPassword() {
    return this.forgotForm.controls.confirmPassword;
  }

  toggleNewPassword(): void {
    this.showNewPassword.update(value => !value);
  }

  toggleConfirmPassword(): void {
    this.showConfirmPassword.update(value => !value);
  }

  // First API call: Send OTP to registered email
  submit(): void {
    if (this.isSubmitting()) return;

    this.forgotForm.markAllAsTouched();

    if (this.forgotForm.invalid || !this.email.value.trim()) {
      if (!this.email.value.trim()) {
        this.email.setErrors({ required: true });
      }

      this.showMessage(
        'warn',
        'Validation Required',
        'Please enter valid details and matching passwords.'
      );
      return;
    }

    const form = this.forgotForm.getRawValue();

    let encryptedNewPassword: string;
    let encryptedConfirmPassword: string;

    try {
      // Encrypt passwords using existing legacy DES encryption
      encryptedNewPassword = this.cryptoService.encryptPassword(form.newPassword);
      encryptedConfirmPassword = this.cryptoService.encryptPassword(form.confirmPassword);
    } catch (error) {
      console.error('Password encryption failed:', error);
      this.showMessage('error', 'Encryption Failed', 'Unable to prepare the password recovery request.');
      return;
    }

    const request: PasswordSetRequest = {
      userInput: form.email.trim(),
      newPassword: encryptedNewPassword,
      confirmPassword: encryptedConfirmPassword,
      isNewLogin: false,
      mfaChallengeId: null,
      otp: null
    };

    // Clear an older recovery attempt
    this.recoveryState.clear();
    this.isSubmitting.set(true);

    this.http.post<PasswordSetResponse>(this.apiUrl, request)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isSubmitting.set(false))
      )
      .subscribe({
        next: response => {
          if (!response.success || !response.data?.mfaRequired) {
            this.showMessage(
              'error',
              'Password Recovery Failed',
              response.message || 'Unable to send verification code.'
            );
            return;
          }

          const challengeId = response.data.mfaChallengeId;

          if (!challengeId) {
            this.showMessage(
              'error',
              'Verification Failed',
              'The API did not return an MFA challenge ID.'
            );
            return;
          }

          // Store recovery details temporarily for the OTP screen
          this.recoveryState.set({
            userInput: request.userInput,
            newPassword: request.newPassword,
            confirmPassword: request.confirmPassword,
            mfaChallengeId: challengeId,
            maskedEmail: response.data.maskedEmail,
            otpExpiresAt: response.data.otpExpiresAt,
            resendAvailableAt: response.data.resendAvailableAt
          });

          this.messageService.add({
            severity: 'success',
            summary: 'Verification Code Sent',
            detail: response.message || 'OTP sent to your registered email.',
            life: 1000
          });

          // Navigate only after API success
          setTimeout(() => {
            void this.router.navigateByUrl('/otp');
          }, 1000);
        },
        error: (error: HttpErrorResponse) => {
          this.showMessage(
            'error',
            'Password Recovery Failed',
            this.getErrorMessage(error)
          );
        }
      });
  }

  private getErrorMessage(error: HttpErrorResponse): string {
    if (error.status === 0) {
      return 'Unable to connect to the API. Check server availability.';
    }

    if (error.status === 429) {
      return 'Too many attempts. Please try again later.';
    }

    const apiMessage = error.error?.message;

    return typeof apiMessage === 'string' && apiMessage.trim()
      ? apiMessage
      : 'Unable to send verification code. Please try again.';
  }

  private showMessage(
    severity: 'success' | 'info' | 'warn' | 'error',
    summary: string,
    detail: string
  ): void {
    this.messageService.add({ severity, summary, detail, life: 3500 });
  }
}
