import { Injectable, computed, signal } from '@angular/core';
import { LoginResponseDto } from '../auth/models/login.model';
import { UserRole } from '../enums/user-role.enum';

@Injectable({
  providedIn: 'root'
})
export class SessionStateService {
  private readonly TOKEN_KEY = 'connect_access_token';
  private readonly REFRESH_TOKEN_KEY = 'connect_refresh_token';
  private readonly USER_ID_KEY = 'connect_user_id';
  private readonly USER_ROLE_KEY = 'connect_user_role';
  private readonly ACCESS_EXPIRY_KEY = 'connect_access_token_expires_at';
  private readonly REFRESH_EXPIRY_KEY = 'connect_refresh_token_expires_at';

  private readonly validRoles: number[] = [
    UserRole.SuperAdmin,
    UserRole.Auditor,
    UserRole.User,
    UserRole.Client,
    UserRole.TeamLead,
    UserRole.Manager
  ];

  private readonly accessTokenState = signal<string | null>(
    this.getStoredValue(this.TOKEN_KEY)
  );

  private readonly refreshTokenState = signal<string | null>(
    this.getStoredValue(this.REFRESH_TOKEN_KEY)
  );

  private readonly userIdState = signal<number | string | null>(
    this.getStoredValue(this.USER_ID_KEY)
  );

  private readonly userRoleState = signal<UserRole | null>(
    this.getStoredRole()
  );

  private readonly accessExpiryState = signal<string | null>(
    this.getStoredValue(this.ACCESS_EXPIRY_KEY)
  );

  private readonly refreshExpiryState = signal<string | null>(
    this.getStoredValue(this.REFRESH_EXPIRY_KEY)
  );

  readonly accessToken = this.accessTokenState.asReadonly();
  readonly refreshToken = this.refreshTokenState.asReadonly();
  readonly userId = this.userIdState.asReadonly();
  readonly userRole = this.userRoleState.asReadonly();
  readonly accessTokenExpiresAt = this.accessExpiryState.asReadonly();
  readonly refreshTokenExpiresAt = this.refreshExpiryState.asReadonly();

  readonly isAuthenticated = computed(() =>
    !!this.accessTokenState() ||
    this.hasValidRefreshToken()
  );

  // Save tokens and user details after login or token refresh
  setSession(response: LoginResponseDto): void {
    if (
      response.mfaRequired ||
      !response.accessToken ||
      !response.refreshToken
    ) {
      throw new Error('Authentication is incomplete.');
    }

    const role = Number(response.userRole);

    if (!this.validRoles.includes(role)) {
      throw new Error(`Unknown user role: ${role}`);
    }

    if (response.userId === null || response.userId === undefined) {
      throw new Error('User ID is missing.');
    }

    this.storeValue(this.TOKEN_KEY, response.accessToken);
    this.storeValue(this.REFRESH_TOKEN_KEY, response.refreshToken);
    this.storeValue(this.USER_ID_KEY, String(response.userId));
    this.storeValue(this.USER_ROLE_KEY, String(role));
    this.storeValue(this.ACCESS_EXPIRY_KEY, response.accessTokenExpiresAt);
    this.storeValue(this.REFRESH_EXPIRY_KEY, response.refreshTokenExpiresAt);

    this.accessTokenState.set(response.accessToken);
    this.refreshTokenState.set(response.refreshToken);
    this.userIdState.set(response.userId);
    this.userRoleState.set(role as UserRole);
    this.accessExpiryState.set(response.accessTokenExpiresAt);
    this.refreshExpiryState.set(response.refreshTokenExpiresAt);
  }

  // Check whether the stored refresh token is still usable
  hasValidRefreshToken(): boolean {
    const token = this.refreshTokenState();
    const expiresAt = this.refreshExpiryState();

    if (!token || !expiresAt) return false;

    const expiryTime = Date.parse(expiresAt);

    return Number.isFinite(expiryTime) && expiryTime > Date.now();
  }

  // Check whether the access token has expired
  isAccessTokenExpired(): boolean {
    const expiresAt = this.accessExpiryState();

    if (!this.accessTokenState()) return true;
    if (!expiresAt) return false;

    const expiryTime = Date.parse(expiresAt);

    return Number.isFinite(expiryTime) && expiryTime <= Date.now();
  }

  // Clear all authentication information
  clearSession(): void {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(this.TOKEN_KEY);
      localStorage.removeItem(this.REFRESH_TOKEN_KEY);
      localStorage.removeItem(this.USER_ID_KEY);
      localStorage.removeItem(this.USER_ROLE_KEY);
      localStorage.removeItem(this.ACCESS_EXPIRY_KEY);
      localStorage.removeItem(this.REFRESH_EXPIRY_KEY);
    }

    this.accessTokenState.set(null);
    this.refreshTokenState.set(null);
    this.userIdState.set(null);
    this.userRoleState.set(null);
    this.accessExpiryState.set(null);
    this.refreshExpiryState.set(null);
  }

  private storeValue(key: string, value: string | null): void {
    if (typeof localStorage === 'undefined') return;

    if (value !== null && value !== '') {
      localStorage.setItem(key, value);
    } else {
      localStorage.removeItem(key);
    }
  }

  private getStoredValue(key: string): string | null {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  }

  private getStoredRole(): UserRole | null {
    const storedRole = this.getStoredValue(this.USER_ROLE_KEY);
    if (!storedRole) return null;

    const role = Number(storedRole);
    return this.validRoles.includes(role)
      ? role as UserRole
      : null;
  }
}
