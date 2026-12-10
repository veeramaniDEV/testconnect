import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { ClientSelectionService } from '../services/client-selection.service';

export const clientSelectionGuard: CanActivateFn = () => {
  const clientSelection = inject(ClientSelectionService);
  const router = inject(Router);

  return clientSelection.hasSelectedClient()
    ? true
    : router.createUrlTree(['/app/connect/home']);
};