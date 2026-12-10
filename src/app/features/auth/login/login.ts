
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { finalize } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';
import { InputTextModule } from 'primeng/inputtext';
import { CheckboxModule } from 'primeng/checkbox';
import { environment } from '../../../../environments/environment';
import { LoadingService } from '../../../core/services/loading.service';
import { SessionStateService } from '../../../core/services/session-state.service';
import { LoginMfaStateService } from '../../../core/services/login-mfa-state.service';
import { CryptoService } from '../../../core/security/crypto.service';
import { LoginApiResponse, LoginResponseDto } from '../../../core/auth/models/login.model';
import { UserRole } from '../../../core/enums/user-role.enum';
import { PasswordRecoveryStateService } from '../../../core/services/password-recovery.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, InputTextModule, CheckboxModule, ToastModule],
  providers: [MessageService],
  templateUrl: './login.html',
  styleUrl: './login.scss'
})
export class Login {
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly messageService = inject(MessageService);
  private readonly loadingService = inject(LoadingService);
  private readonly sessionState = inject(SessionStateService);
  private readonly loginMfaState = inject(LoginMfaStateService);
  private readonly recoveryState = inject(PasswordRecoveryStateService);
  private readonly cryptoService = inject(CryptoService);

  readonly showPassword = signal(false);
  readonly isSubmitting = signal(false);
  readonly mfaRequired = signal(false);
  readonly maskedEmail = signal<string | null>(null);

  readonly loginForm = this.fb.nonNullable.group({
    email: ['', Validators.required],
    password: ['', Validators.required],
    rememberMe: [false]
  });

  get email() {
    return this.loginForm.controls.email;
  }

  get password() {
    return this.loginForm.controls.password;
  }

  togglePassword(): void {
    this.showPassword.update(value => !value);
  }

  // Login API
  login(): void {
    if (this.isSubmitting()) return;

    this.loginForm.markAllAsTouched();

    if (this.loginForm.invalid) {
      this.showMessage('warn', 'Validation Required', 'Please enter your username and password.');
      return;
    }

    const formValue = this.loginForm.getRawValue();
    const username = formValue.email.trim();

    if (!username) {
      this.email.setErrors({ required: true });
      this.showMessage('warn', 'Validation Required', 'Please enter your email or username.');
      return;
    }

    // Clear previous authentication and recovery state
    this.sessionState.clearSession();
    this.loginMfaState.clear();
    this.recoveryState.clear();
    this.mfaRequired.set(false);
    this.maskedEmail.set(null);

    let encryptedPassword: string;

    try {
      // Legacy DES encryption compatibility
      encryptedPassword = this.cryptoService.encryptPassword(formValue.password);
    } catch (error) {
      console.error('Password encryption failed:', error);
      this.showMessage('error', 'Encryption Failed', 'Unable to prepare the login request.');
      return;
    }

    const request = {
      userInput: username,
      password: encryptedPassword
    };

    this.isSubmitting.set(true);
    this.loadingService.show();

    this.http.post<LoginApiResponse>(
      `${environment.apiBaseUrl}/api/auth/sessions`,
      request
    )
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.stopLoading())
      )
      .subscribe({
        next: response => {
          if (!response.success || !response.data) {
            this.showMessage('error', 'Login Failed', response.message || 'Invalid login response.');
            return;
          }

          void this.handleLoginResponse(response.data);
        },
        error: (error: HttpErrorResponse) => {
          this.handleLoginError(error);
        }
      });
  }

  // Handle normal login or MFA-required login
  private async handleLoginResponse(response: LoginResponseDto): Promise<void> {
    if (response.mfaRequired) {
      if (!response.mfaChallengeId) {
        this.showMessage('error', 'MFA Failed', 'MFA challenge ID was not returned by the API.');
        return;
      }

      if (!response.otpExpiresAt || !response.resendAvailableAt) {
        this.showMessage('error', 'MFA Failed', 'MFA expiry details were not returned by the API.');
        return;
      }

      // Do not store JWT until OTP verification succeeds
      this.loginMfaState.set({
        mfaChallengeId: response.mfaChallengeId,
        maskedEmail: response.maskedEmail,
        otpExpiresAt: response.otpExpiresAt,
        resendAvailableAt: response.resendAvailableAt
      });

      this.mfaRequired.set(true);
      this.maskedEmail.set(response.maskedEmail);

      try {
        const navigated = await this.router.navigateByUrl('/otp');

        if (!navigated) {
          this.loginMfaState.clear();
          this.showMessage('error', 'Navigation Failed', 'Unable to open the OTP screen.');
        }
      } catch (error) {
        this.loginMfaState.clear();
        console.error('MFA navigation error:', error);
        this.showMessage('error', 'Navigation Failed', 'Unable to open the OTP screen.');
      }

      return;
    }

    await this.completeLogin(response);
  }

  // Complete login when MFA is not required
  private async completeLogin(response: LoginResponseDto): Promise<void> {
    if (!response.accessToken || !response.refreshToken) {
      this.showMessage('error', 'Login Failed', 'Authentication tokens were not returned by the API.');
      return;
    }

    const role = Number(response.userRole);

    const allowedRoles: number[] = [
      UserRole.SuperAdmin,
      UserRole.User,
      UserRole.Client,
      UserRole.Manager
    ];

    if (!allowedRoles.includes(role)) {
      this.sessionState.clearSession();
      this.showMessage('warn', 'Access Not Configured', `Application permissions are not configured for role ${role}.`);
      return;
    }

    try {
      this.sessionState.setSession(response);

      const landingUrl = role === UserRole.Client
        ? '/app/connect-portal/dashboard'
        : '/app/connect/home';

      const navigated = await this.router.navigateByUrl(landingUrl, { replaceUrl: true });

      if (!navigated) {
        this.sessionState.clearSession();
        this.showMessage('error', 'Navigation Failed', 'Application navigation was cancelled.');
      }
    } catch (error) {
      this.sessionState.clearSession();
      console.error('Application navigation error:', error);
      this.showMessage('error', 'Navigation Failed', 'Unable to open the application.');
    }
  }

  // Handle login API errors
  private handleLoginError(error: HttpErrorResponse): void {
    let detail = 'Login failed. Please try again.';

    switch (error.status) {
      case 0:
        detail = 'Unable to connect to the API. Check server availability and CORS.';
        break;
      case 400:
        detail = 'Invalid login request.';
        break;
      case 401:
        detail = 'Invalid username or password.';
        break;
      case 403:
        detail = 'You do not have permission to log in.';
        break;
      case 429:
        detail = 'Too many login attempts. Please try again later.';
        break;
      default:
        if (error.status >= 500) {
          detail = 'Server error. Please try again later.';
        }
        break;
    }

    // Display the actual API error message when available
    const apiMessage =
      typeof error.error?.message === 'string'
        ? error.error.message.trim()
        : '';

    this.showMessage(
      'error',
      'Login Failed',
      apiMessage || detail
    );
  }

  private stopLoading(): void {
    this.loadingService.hide();
    this.isSubmitting.set(false);
  }

  private showMessage(
    severity: 'success' | 'info' | 'warn' | 'error',
    summary: string,
    detail: string
  ): void {
    this.messageService.add({ severity, summary, detail, life: 3500 });
  }
}
