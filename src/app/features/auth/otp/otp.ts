
import { Component, DestroyRef, OnInit, computed, effect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { InputOtpModule } from 'primeng/inputotp';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';
import { environment } from '../../../../environments/environment';
import { LoginApiResponse, LoginResponseDto } from '../../../core/auth/models/login.model';
import { SessionStateService } from '../../../core/services/session-state.service';
import { LoginMfaStateService } from '../../../core/services/login-mfa-state.service';
import { UserRole } from '../../../core/enums/user-role.enum';
import { PasswordRecoveryStateService } from '../../../core/services/password-recovery.service';
import { PasswordSetRequest, PasswordSetResponse } from '../../../core/interface/password-recovery.models';

interface ResendOtpResponse {
  data: {
    mfaChallengeId?: string | null;
    maskedEmail?: string | null;
    otpExpiresAt?: string | null;
    resendAvailableAt?: string | null;
  } | null;
  success: boolean;
  message: string;
  statusCode: number;
  errors: string[];
}

type OtpMode = 'login' | 'recovery';

@Component({
  selector: 'app-otp',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, InputOtpModule, ToastModule],
  providers: [MessageService],
  templateUrl: './otp.html',
  styleUrl: './otp.scss'
})
export class Otp implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly messageService = inject(MessageService);
  private readonly sessionState = inject(SessionStateService);
  private readonly loginMfaState = inject(LoginMfaStateService);
  private readonly recoveryState = inject(PasswordRecoveryStateService);

  private readonly baseUrl = environment.apiBaseUrl;
  private readonly loginVerifyUrl = `${this.baseUrl}/api/auth/mfa/verifications`;
  private readonly passwordSetUrl = `${this.baseUrl}/api/auth/passwordSet`;
  private readonly resendUrl = `${this.baseUrl}/api/auth/mfa/challenges`;

  private mode: OtpMode | null = null;
  private timerId: ReturnType<typeof setInterval> | null = null;
  private redirectTimer: ReturnType<typeof setTimeout> | null = null;
  private otpExpiresAt = 0;
  private resendAvailableAt = 0;

  readonly isSubmitting = signal(false);
  readonly isResending = signal(false);
  readonly isCompleted = signal(false);
  readonly otpRemainingSeconds = signal(0);
  readonly resendRemainingSeconds = signal(0);
  readonly maskedEmail = signal<string | null>(null);

  readonly isOtpExpired = computed(() => this.otpRemainingSeconds() <= 0);
  readonly isLoginMfa = computed(() => this.mode === 'login');

  readonly canResend = computed(() =>
    this.resendRemainingSeconds() <= 0 &&
    !this.isSubmitting() &&
    !this.isResending() &&
    !this.isCompleted() &&
    this.mode !== null
  );

  readonly otpTimer = computed(() => this.formatTime(this.otpRemainingSeconds()));
  readonly resendTimer = computed(() => this.formatTime(this.resendRemainingSeconds()));

  readonly otpForm = this.fb.nonNullable.group({
    otp: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]]
  });

  get otp() {
    return this.otpForm.controls.otp;
  }

  constructor() {
    effect(() => {
      const shouldDisable =
        this.isSubmitting() ||
        this.isResending() ||
        this.isCompleted() ||
        this.isOtpExpired();

      if (shouldDisable && this.otp.enabled) {
        this.otp.disable({ emitEvent: false });
      } else if (!shouldDisable && this.otp.disabled) {
        this.otp.enable({ emitEvent: false });
      }
    });

    this.destroyRef.onDestroy(() => {
      this.stopTimer();

      if (this.redirectTimer !== null) {
        clearTimeout(this.redirectTimer);
      }
    });
  }

  ngOnInit(): void {
    const loginMfa = this.loginMfaState.get();
    const recovery = this.recoveryState.get();

    // Identify which flow opened the OTP screen
    if (loginMfa) {
      this.mode = 'login';
      this.maskedEmail.set(loginMfa.maskedEmail);

      this.initializeTimer(
        loginMfa.otpExpiresAt,
        loginMfa.resendAvailableAt
      );
      return;
    }

    if (recovery) {
      this.mode = 'recovery';
      this.maskedEmail.set(recovery.maskedEmail);

      this.initializeTimer(
        recovery.otpExpiresAt,
        recovery.resendAvailableAt
      );
      return;
    }

    // OTP page opened without an active challenge
    void this.router.navigateByUrl('/login', {
      replaceUrl: true
    });
  }

  private initializeTimer(
    otpExpiry: string | null,
    resendAvailable: string | null
  ): void {
    if (!otpExpiry || !resendAvailable) {
      this.showMessage(
        'error',
        'Missing OTP Details',
        'OTP expiry information is unavailable.'
      );
      return;
    }

    const expiryTime = Date.parse(otpExpiry);
    const resendTime = Date.parse(resendAvailable);

    if (!Number.isFinite(expiryTime) || !Number.isFinite(resendTime)) {
      this.showMessage(
        'error',
        'Invalid OTP Details',
        'The API returned invalid OTP expiry information.'
      );
      return;
    }

    this.otpExpiresAt = expiryTime;
    this.resendAvailableAt = resendTime;

    this.stopTimer();
    this.updateTimer();

    this.timerId = setInterval(() => this.updateTimer(), 1000);
  }

  private updateTimer(): void {
    const now = Date.now();

    this.otpRemainingSeconds.set(
      Math.max(0, Math.ceil((this.otpExpiresAt - now) / 1000))
    );

    this.resendRemainingSeconds.set(
      Math.max(0, Math.ceil((this.resendAvailableAt - now) / 1000))
    );
  }

  private stopTimer(): void {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private formatTime(seconds: number): string {
    const minutes = Math.floor(seconds / 60);
    const remaining = seconds % 60;

    return `${String(minutes).padStart(2, '0')}:${String(remaining).padStart(2, '0')}`;
  }

  // Verify OTP for Login MFA or Forgot Password
  verifyOtp(): void {
    if (this.isSubmitting() || this.isResending() || this.isCompleted()) return;

    this.updateTimer();

    if (this.isOtpExpired()) {
      this.showMessage('warn', 'OTP Expired', 'Your OTP has expired. Please resend OTP.');
      return;
    }

    this.otpForm.markAllAsTouched();

    if (this.otpForm.invalid) {
      this.showMessage('warn', 'Invalid OTP', 'Please enter a valid 6-digit OTP.');
      return;
    }

    if (this.mode === 'login') {
      this.verifyLoginOtp();
      return;
    }

    if (this.mode === 'recovery') {
      this.verifyPasswordRecoveryOtp();
    }
  }

  // Login MFA verification API
  private verifyLoginOtp(): void {
    const loginMfa = this.loginMfaState.get();

    if (!loginMfa) {
      this.showMessage('warn', 'Session Missing', 'Please sign in again.');
      return;
    }

    const request = {
      mfaChallengeId: loginMfa.mfaChallengeId,
      otp: Number(this.otp.value)
    };

    this.isSubmitting.set(true);

    this.http.post<LoginApiResponse>(this.loginVerifyUrl, request)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isSubmitting.set(false))
      )
      .subscribe({
        next: response => {
          if (!response.success || !response.data) {
            this.showMessage(
              'error',
              'Verification Failed',
              response.message || 'Unable to verify OTP.'
            );
            return;
          }

          if (
            response.data.mfaRequired ||
            !response.data.accessToken ||
            !response.data.refreshToken
          ) {
            this.showMessage(
              'error',
              'Verification Incomplete',
              'Authentication tokens were not returned.'
            );
            return;
          }

          void this.completeLogin(response.data);
        },
        error: (error: HttpErrorResponse) => {
          this.showMessage('error', 'Verification Failed', this.getErrorMessage(error));
        }
      });
  }

  // Save tokens after MFA verification and navigate to dashboard
  private async completeLogin(response: LoginResponseDto): Promise<void> {
    const role = Number(response.userRole);

    const allowedRoles: number[] = [
      UserRole.SuperAdmin,
      UserRole.User,
      UserRole.Client,
      UserRole.Manager
    ];

    if (!allowedRoles.includes(role)) {
      this.showMessage(
        'warn',
        'Access Not Configured',
        `Application permissions are not configured for role ${role}.`
      );
      return;
    }

    this.isCompleted.set(true);
    this.stopTimer();

    try {
      // Save JWT only after successful MFA verification
      this.sessionState.setSession(response);
      this.loginMfaState.clear();
      this.otpForm.reset();

      const dashboardUrl = role === UserRole.Client
        ? '/app/connect-portal/dashboard'
        : '/app/connect/dashboard';

      this.showMessage(
        'success',
        'Login Successful',
        'MFA verification completed successfully.'
      );

      // Show success message for 3 seconds
      this.redirectTimer = setTimeout(async () => {
        try {
          const navigated = await this.router.navigateByUrl(dashboardUrl, {
            replaceUrl: true
          });

          if (!navigated) {
            throw new Error('Dashboard navigation was cancelled.');
          }
        } catch (error) {
          console.error('Dashboard navigation error:', error);
          this.sessionState.clearSession();
          this.isCompleted.set(false);
          this.showMessage(
            'error',
            'Navigation Failed',
            'Unable to open the dashboard. Please sign in again.'
          );
        }
      }, 1000);
    } catch (error) {
      this.isCompleted.set(false);
      this.sessionState.clearSession();
      console.error('MFA login error:', error);
      this.showMessage('error', 'Login Failed', 'Unable to complete authentication.');
    }
  }

  // Existing Forgot Password OTP verification
  private verifyPasswordRecoveryOtp(): void {
    const recovery = this.recoveryState.get();

    if (!recovery) {
      this.showMessage('warn', 'Recovery Missing', 'Please restart password recovery.');
      return;
    }

    const request: PasswordSetRequest = {
      userInput: recovery.userInput,
      newPassword: recovery.newPassword,
      confirmPassword: recovery.confirmPassword,
      isNewLogin: recovery.isNewLogin ?? false,
      mfaChallengeId: recovery.mfaChallengeId,
      otp: Number(this.otp.value)
    };

    this.isSubmitting.set(true);

    this.http.post<PasswordSetResponse>(this.passwordSetUrl, request)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isSubmitting.set(false))
      )
      .subscribe({
        next: response => {
          if (!response.success || response.data?.passwordChanged !== true) {
            this.showMessage(
              'error',
              'Verification Failed',
              response.message || 'Password update was not confirmed.'
            );
            return;
          }

          this.isCompleted.set(true);
          this.stopTimer();
          this.recoveryState.clear();
          this.otpForm.reset();

          this.showMessage(
            'success',
            'Password Updated',
            response.message || 'Your password has been changed successfully.'
          );

          this.redirectTimer = setTimeout(() => {
            void this.router.navigateByUrl('/login', {
              replaceUrl: true
            });
          }, 1000);
        },
        error: (error: HttpErrorResponse) => {
          this.showMessage('error', 'Verification Failed', this.getErrorMessage(error));
        }
      });
  }

  // Resend OTP for both Login MFA and Forgot Password
  resendOtp(): void {
    this.updateTimer();

    if (!this.canResend()) return;

    const challengeId = this.mode === 'login'
      ? this.loginMfaState.get()?.mfaChallengeId
      : this.recoveryState.get()?.mfaChallengeId;

    if (!challengeId) {
      this.showMessage('warn', 'Session Missing', 'OTP challenge is unavailable.');
      return;
    }

    this.isResending.set(true);

    this.http.post<ResendOtpResponse>(
      this.resendUrl,
      { mfaChallengeId: challengeId }
    )
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isResending.set(false))
      )
      .subscribe({
        next: response => {
          if (!response.success) {
            this.showMessage(
              'error',
              'Resend Failed',
              response.message || 'Unable to resend OTP.'
            );
            return;
          }

          const data = response.data;
          const now = Date.now();

          // Use backend OTP expiry when available
          const otpExpiresAt = data?.otpExpiresAt ||
            new Date(now + 5 * 60 * 1000).toISOString();

          // Frontend policy: Resend enabled after 2 minutes
          const resendAvailableAt = new Date(
            now + 2 * 60 * 1000
          ).toISOString();

          const updatedChallenge = {
            mfaChallengeId: data?.mfaChallengeId || challengeId,
            maskedEmail: data?.maskedEmail ?? null,
            otpExpiresAt,
            resendAvailableAt
          };

          if (this.mode === 'login') {
            this.loginMfaState.updateChallenge(updatedChallenge);
          } else {
            this.recoveryState.updateChallenge(updatedChallenge);
          }

          if (data?.maskedEmail) {
            this.maskedEmail.set(data.maskedEmail);
          }

          // Reset OTP field and restart timers
          this.otpForm.reset();
          this.initializeTimer(otpExpiresAt, resendAvailableAt);

          this.showMessage(
            'success',
            'OTP Resent',
            response.message || 'A new OTP has been sent.'
          );
        },
        error: (error: HttpErrorResponse) => {
          this.showMessage('error', 'Resend Failed', this.getErrorMessage(error));
        }
      });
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
      : 'Request failed. Please try again.';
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
