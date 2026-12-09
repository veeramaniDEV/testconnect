
import { Injectable } from '@angular/core';

export interface LoginMfaData {
  mfaChallengeId: string;
  maskedEmail: string | null;
  otpExpiresAt: string | null;
  resendAvailableAt: string | null;
}

@Injectable({
  providedIn: 'root'
})
export class LoginMfaStateService {
  private mfaData: LoginMfaData | null = null;

  // Save challenge details after login
  set(data: LoginMfaData): void {
    this.mfaData = { ...data };
  }

  get(): LoginMfaData | null {
    return this.mfaData ? { ...this.mfaData } : null;
  }

  updateChallenge(data: Partial<LoginMfaData>): void {
    if (!this.mfaData) return;

    this.mfaData = {
      ...this.mfaData,
      ...data
    };
  }

  clear(): void {
    this.mfaData = null;
  }
}
