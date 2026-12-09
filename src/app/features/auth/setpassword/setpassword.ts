
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { ToastModule } from 'primeng/toast';
import { InputTextModule } from 'primeng/inputtext';
import { MessageService } from 'primeng/api';
import { environment } from '../../../../environments/environment';
import { CryptoService } from '../../../core/security/crypto.service';
import { PasswordRecoveryStateService } from '../../../core/services/password-recovery.service';
import { ApiResponse } from '../../../core/auth/models/api-response.model';
import { PasswordSetRequest, PasswordSetResponse } from '../../../core/interface/password-recovery.models';


function passwordMatchValidator(control: AbstractControl): ValidationErrors | null {
  const password = control.get('newPassword')?.value;
  const confirmPassword = control.get('confirmPassword')?.value;

  if (!password || !confirmPassword) return null;
  return password === confirmPassword ? null : { passwordMismatch: true };
}

@Component({
  selector: 'app-setpassword',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, InputTextModule, ToastModule],
  providers: [MessageService],
  templateUrl: './setpassword.html',
  styleUrl: './setpassword.scss'
})

export class Setpassword implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly messageService = inject(MessageService);
  private readonly cryptoService = inject(CryptoService);
  private readonly recoveryState = inject(PasswordRecoveryStateService);

  private readonly baseUrl = environment.apiBaseUrl;
  private readonly activationUrl = `${this.baseUrl}/api/auth/UserActivationAsync`;
  private readonly passwordSetUrl = `${this.baseUrl}/api/auth/passwordSet`;

  private redirectTimer: ReturnType<typeof setTimeout> | null = null;

  readonly showNewPassword = signal(false);
  readonly showConfirmPassword = signal(false);
  readonly isActivating = signal(false);
  readonly isActivated = signal(false);
  readonly isSubmitting = signal(false);
  readonly isCompleted = signal(false);
  readonly activationError = signal<string | null>(null);

  readonly resetForm = this.fb.nonNullable.group({
    userInput: ['', Validators.required],
    newPassword: ['', [
      Validators.required,
      Validators.minLength(8),
      Validators.pattern(/^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/)
    ]],
    confirmPassword: ['', Validators.required]
  }, {
    validators: passwordMatchValidator
  });

  get userInput() {
    return this.resetForm.controls.userInput;
  }

  get newPassword() {
    return this.resetForm.controls.newPassword;
  }

  get confirmPassword() {
    return this.resetForm.controls.confirmPassword;
  }

  constructor() {
    this.destroyRef.onDestroy(() => {
      if (this.redirectTimer !== null) {
        clearTimeout(this.redirectTimer);
      }
    });
  }

  ngOnInit(): void {
    const userId = this.route.snapshot.queryParamMap.get('userId');
    const emailAddress = this.route.snapshot.queryParamMap.get('emailAddress');
    const username = this.route.snapshot.queryParamMap.get('userInput');

    // Populate username/email from URL
    this.userInput.setValue(username || emailAddress || '');

    // Validate activation URL parameters
    if (!userId || !emailAddress?.trim()) {
      this.isActivated.set(false);
      this.activationError.set(
        'Invalid activation link. User ID or email address is missing.'
      );
      return;
    }

    // Call activation API only when URL parameters are valid
    this.activateUser(userId, emailAddress.trim());
  }

  // Activate user using URL query parameters

  private activateUser(userId: string, emailAddress: string): void {
    const params = new HttpParams()
      .set('userId', userId)
      .set('emailAddress', emailAddress);

    this.isActivating.set(true);
    this.isActivated.set(false);
    this.activationError.set(null);

    this.http.put<ApiResponse>(
      this.activationUrl,
      null,
      { params }
    )
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isActivating.set(false))
      )
      .subscribe({
        next: response => {
          if (response?.success === true && response?.data === true) {
            this.isActivated.set(true);
            this.activationError.set(null);

            this.showMessage(
              'success',
              'Account Activated',
              response.message || 'User activated successfully.'
            );
            return;
          }

          this.isActivated.set(false);
          this.activationError.set(
            response?.message || 'Unable to activate your account.'
          );
        },
        error: (error: HttpErrorResponse) => {
          this.isActivated.set(false);
          this.activationError.set(this.getErrorMessage(error));
        }
      });
  }

  toggleNewPassword(): void {
    this.showNewPassword.update(value => !value);
  }

  toggleConfirmPassword(): void {
    this.showConfirmPassword.update(value => !value);
  }

  // Set password for newly activated user
  resetPassword(): void {
    if (
      this.isActivating() ||
      !this.isActivated() ||
      this.isSubmitting() ||
      this.isCompleted()
    ) return;

    this.resetForm.markAllAsTouched();

    if (this.resetForm.invalid || !this.userInput.value.trim()) {
      if (!this.userInput.value.trim()) {
        this.userInput.setErrors({ required: true });
      }

      this.showMessage(
        'warn',
        'Validation Required',
        'Please enter valid details and matching passwords.'
      );
      return;
    }

    const form = this.resetForm.getRawValue();

    let encryptedNewPassword: string;
    let encryptedConfirmPassword: string;

    try {
      // Reuse existing legacy DES encryption
      encryptedNewPassword = this.cryptoService.encryptPassword(form.newPassword);
      encryptedConfirmPassword = this.cryptoService.encryptPassword(form.confirmPassword);
    } catch (error) {
      console.error('Password encryption failed:', error);

      this.showMessage(
        'error',
        'Encryption Failed',
        'Unable to prepare the password request.'
      );
      return;
    }

    const request: PasswordSetRequest = {
      userInput: form.userInput.trim(),
      newPassword: encryptedNewPassword,
      confirmPassword: encryptedConfirmPassword,
      isNewLogin: true,
      mfaChallengeId: null,
      otp: null
    };

    this.recoveryState.clear();
    this.isSubmitting.set(true);

    this.http.post<PasswordSetResponse>(this.passwordSetUrl, request)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isSubmitting.set(false))
      )
      .subscribe({
        next: response => {
          if (!response.success) {
            this.showMessage(
              'error',
              'Password Setup Failed',
              response.message || 'Unable to set password.'
            );
            return;
          }

          // If backend requires OTP, use the existing OTP screen
          if (response.data?.mfaRequired) {
            if (
              !response.data.mfaChallengeId ||
              !response.data.otpExpiresAt ||
              !response.data.resendAvailableAt
            ) {
              this.showMessage(
                'error',
                'Verification Failed',
                'The API did not return complete OTP details.'
              );
              return;
            }

            this.recoveryState.set({
              userInput: request.userInput,
              newPassword: request.newPassword,
              confirmPassword: request.confirmPassword,
              isNewLogin: true,
              mfaChallengeId: response.data.mfaChallengeId,
              maskedEmail: response.data.maskedEmail,
              otpExpiresAt: response.data.otpExpiresAt,
              resendAvailableAt: new Date(
                Date.now() + 2 * 60 * 1000
              ).toISOString()
            });

            void this.router.navigateByUrl('/otp');
            return;
          }

          // Do not redirect until backend confirms password change
          if (response.data?.passwordChanged !== true) {
            this.showMessage(
              'warn',
              'Password Setup Incomplete',
              response.message || 'Password update was not confirmed.'
            );
            return;
          }

          this.completePasswordSetup(
            response.message || 'Your password has been set successfully.'
          );
        },
        error: (error: HttpErrorResponse) => {
          this.showMessage(
            'error',
            'Password Setup Failed',
            this.getErrorMessage(error)
          );
        }
      });
  }

  private completePasswordSetup(message: string): void {
    this.isCompleted.set(true);
    this.resetForm.reset();
    this.recoveryState.clear();

    this.showMessage('success', 'Password Updated', message);

    // Display success message for 3 seconds
    this.redirectTimer = setTimeout(() => {
      void this.router.navigateByUrl('/login', {
        replaceUrl: true
      });
    }, 1000);
  }

  private getErrorMessage(error: HttpErrorResponse): string {
    if (error.status === 0) {
      return 'Unable to connect to the API.';
    }

    if (error.status === 429) {
      return 'Too many attempts. Please try again later.';
    }

    const message = error.error?.message;

    return typeof message === 'string' && message.trim()
      ? message
      : 'Unable to process your request. Please try again.';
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
