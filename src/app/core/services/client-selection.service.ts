import { Injectable, computed, signal } from '@angular/core';

export interface ClientOption {
  id: number;
  name: string;
}

@Injectable({
  providedIn: 'root'
})
export class ClientSelectionService {
  private readonly selectedClientState = signal<ClientOption | null>(null);

  readonly selectedClient = this.selectedClientState.asReadonly();

  readonly selectedClientId = computed(() =>
    this.selectedClient()?.id ?? null
  );

  readonly selectedClientName = computed(() =>
    this.selectedClient()?.name ?? ''
  );

  readonly hasSelectedClient = computed(() =>
    this.selectedClient() !== null
  );

  selectClient(client: ClientOption | null): void {
    this.selectedClientState.set(client);
  }

  clear(): void {
    this.selectedClientState.set(null);
  }
}