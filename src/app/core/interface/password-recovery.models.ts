export interface PasswordSetRequest {
  userInput: string;
  newPassword: string;
  confirmPassword: string;
  isNewLogin: boolean;
  mfaChallengeId: string | null;
  otp: number | null;
}

export interface PasswordSetResponseData {
  mfaRequired: boolean;
  passwordChanged: boolean;
  mfaChallengeId: string | null;
  maskedEmail: string | null;
  otpExpiresAt: string | null;
  resendAvailableAt: string | null;
}

export interface PasswordSetResponse {
  data: PasswordSetResponseData | null;
  success: boolean;
  message: string;
  statusCode: number;
  errors: string[];
}

export interface PasswordRecoveryData {
  userInput: string;
  newPassword: string;
  confirmPassword: string;
  isNewLogin?: boolean;
  mfaChallengeId: string;
  maskedEmail: string | null;
  otpExpiresAt: string | null;
  resendAvailableAt: string | null;
}