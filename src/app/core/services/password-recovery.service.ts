
import { Injectable } from '@angular/core';
import { PasswordRecoveryData } from '../interface/password-recovery.models';

@Injectable({
  providedIn: 'root'
})
export class PasswordRecoveryStateService {
  private recoveryData: PasswordRecoveryData | null = null;

  set(data: PasswordRecoveryData): void {
    this.recoveryData = { ...data };
  }

  get(): PasswordRecoveryData | null {
    return this.recoveryData ? { ...this.recoveryData } : null;
  }

  hasPendingRecovery(): boolean {
    return this.recoveryData !== null;
  }

  // Update challenge and expiry details after resending OTP
  updateChallenge(data: {
    mfaChallengeId?: string | null;
    maskedEmail?: string | null;
    otpExpiresAt?: string | null;
    resendAvailableAt?: string | null;
  }): void {
    if (!this.recoveryData) return;

    this.recoveryData = {
      ...this.recoveryData,
      mfaChallengeId: data.mfaChallengeId || this.recoveryData.mfaChallengeId,
      maskedEmail: data.maskedEmail ?? this.recoveryData.maskedEmail,
      otpExpiresAt: data.otpExpiresAt ?? this.recoveryData.otpExpiresAt,
      resendAvailableAt: data.resendAvailableAt ?? this.recoveryData.resendAvailableAt
    };
  }

  clear(): void {
    this.recoveryData = null;
  }
}
