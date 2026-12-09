import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SessionStateService } from '../services/session-state.service';

export const authGuard: CanActivateFn = () => {
  const session = inject(SessionStateService);
  const router = inject(Router);

  if (session.isAuthenticated()) return true;

  return router.createUrlTree(['/login']);
};
