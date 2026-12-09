import { ApiResponse } from "./api-response.model";

export interface LoginRequestDto {
  userInput: string;
  password: string;
}

export interface LoginResponseDto {
  userId: number | string | null;
  userRole: number | null;
  accessToken: string | null;
  refreshToken: string | null;
  tokenType: string | null;
  accessTokenExpiresAt: string | null;
  refreshTokenExpiresAt: string | null;
  mfaRequired: boolean;
  mfaChallengeId: string | null;
  maskedEmail: string | null;
  otpExpiresAt: string | null;
  resendAvailableAt: string | null;
}

export type LoginApiResponse = ApiResponse<LoginResponseDto>;