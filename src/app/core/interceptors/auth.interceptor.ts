import {
  HttpErrorResponse,
  HttpHandlerFn,
  HttpInterceptorFn,
  HttpRequest
} from '@angular/common/http';
import { HttpClient } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import {
  Observable,
  catchError,
  defer,
  finalize,
  map,
  shareReplay,
  switchMap,
  throwError
} from 'rxjs';
import { environment } from '../../../environments/environment';
import { SessionStateService } from '../services/session-state.service';
import { LoginApiResponse } from '../auth/models/login.model';

let refreshInFlight$: Observable<string> | null = null;

export const authInterceptor: HttpInterceptorFn = (
  req: HttpRequest<unknown>,
  next: HttpHandlerFn
) => {
  const http = inject(HttpClient);
  const router = inject(Router);
  const sessionState = inject(SessionStateService);

  const apiBaseUrl = environment.apiBaseUrl;
  const refreshUrl = `${apiBaseUrl}/api/auth/tokens`;

  // Attach tokens only to CONNECT backend requests
  const isBackendRequest = (url: string): boolean => {
    try {
      const requestUrl = new URL(url, window.location.origin);
      const backendUrl = new URL(apiBaseUrl);

      const basePath = backendUrl.pathname.replace(/\/+$/, '');

      return requestUrl.origin === backendUrl.origin &&
        (
          requestUrl.pathname === `${basePath}/api` ||
          requestUrl.pathname.startsWith(`${basePath}/api/`)
        );
    } catch {
      return false;
    }
  };

  if (!isBackendRequest(req.url)) {
    return next(req);
  }

  const requestUrl = new URL(req.url, window.location.origin);

  // Authentication endpoints must not trigger token refresh
  if (requestUrl.pathname.includes('/api/auth/')) {
    return next(req);
  }

  // Clear the session and navigate to Login
  const logout = (): void => {
    sessionState.clearSession();

    void router.navigateByUrl('/login', {
      replaceUrl: true
    });
  };

  // Add the latest access token to a request
  const withAccessToken = (
    request: HttpRequest<unknown>,
    token: string
  ): HttpRequest<unknown> => {
    return request.clone({
      setHeaders: {
        Authorization: `Bearer ${token}`
      }
    });
  };

  // Refresh access and refresh tokens using one shared request
  const refreshTokens = (): Observable<string> => {
    if (refreshInFlight$) {
      return refreshInFlight$;
    }

    const refreshToken = sessionState.refreshToken();

    if (!refreshToken || !sessionState.hasValidRefreshToken()) {
      return throwError(() => new Error('Refresh token is unavailable or expired.'));
    }

    refreshInFlight$ = defer(() =>
      http.post<LoginApiResponse>(refreshUrl, {
        refreshToken
      })
    ).pipe(
      map(response => {
        if (
          !response.success ||
          !response.data?.accessToken ||
          !response.data?.refreshToken
        ) {
          throw new Error(
            response.message || 'Token refresh failed.'
          );
        }

        // Save replacement access token and refresh token
        sessionState.setSession(response.data);

        return response.data.accessToken;
      }),
      finalize(() => {
        refreshInFlight$ = null;
      }),
      shareReplay({
        bufferSize: 1,
        refCount: false
      })
    );

    return refreshInFlight$;
  };

  // Send the request using the current access token
  const accessToken = sessionState.accessToken();

  const authorizedRequest = accessToken
    ? withAccessToken(req, accessToken)
    : req;

  return next(authorizedRequest).pipe(
    catchError((error: unknown) => {
      if (
        !(error instanceof HttpErrorResponse) ||
        error.status !== 401
      ) {
        return throwError(() => error);
      }

      // If another request already refreshed the token,
      // retry using its replacement token.
      const latestToken = sessionState.accessToken();

      if (
        latestToken &&
        latestToken !== accessToken
      ) {
        return next(withAccessToken(req, latestToken)).pipe(
          catchError(retryError => {
            if (
              retryError instanceof HttpErrorResponse &&
              retryError.status === 401
            ) {
              logout();
            }

            return throwError(() => retryError);
          })
        );
      }

      // Prevent refresh if the refresh token has expired
      if (!sessionState.hasValidRefreshToken()) {
        logout();
        return throwError(() => error);
      }

      return refreshTokens().pipe(
        switchMap(newAccessToken =>
          next(withAccessToken(req, newAccessToken))
        ),
        catchError(refreshError => {
          // Do not keep an invalid session after refresh failure
          logout();
          return throwError(() => refreshError);
        })
      );
    })
  );
};
