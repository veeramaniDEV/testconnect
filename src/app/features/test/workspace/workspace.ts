import { Component, inject } from '@angular/core';
import { ClientSelectionService } from '../../../core/services/client-selection.service';

@Component({
  selector: 'app-workspace',
  standalone: true,
  imports: [],
  templateUrl: './workspace.html',
  styleUrl: './workspace.scss'
})
export class Workspace {
  private readonly clientSelection = inject(ClientSelectionService);

  readonly selectedClient = this.clientSelection.selectedClient;
  readonly clientId = this.clientSelection.selectedClientId;
  readonly clientName = this.clientSelection.selectedClientName;
}