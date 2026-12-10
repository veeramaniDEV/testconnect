import { Component, computed, effect, inject, signal } from '@angular/core';
import { ClientSelectionService } from '../../../core/services/client-selection.service';
import { SessionStateService } from '../../../core/services/session-state.service';
import { UserRole } from '../../../core/enums/user-role.enum';
import { ClientDocument } from '../../../core/interface/client/client.models';
import { MessageService } from 'primeng/api';
import { ToastModule } from 'primeng/toast';
import { ClientAssign } from '../../setting/client-assign/client-assign';
import { ClientDemographics } from '../../setting/clientlist-addupdate/client-demographics/client-demographics';
import { ClientDocuments } from '../../setting/clientlist-addupdate/client-documents/client-documents';

type WorkspaceTab =
  | 'dashboard'
  | 'demographics'
  | 'production'
  | 'documents'
  | 'workforce'
  | 'issue-reporting'
  | 'billing'
  | 'reports';

interface WorkspaceMenu {
  id: WorkspaceTab;
  label: string;
  icon: string;
  description: string;
}

@Component({
  selector: 'app-workspace',
  standalone: true,
  imports: [
    ToastModule,
    ClientDemographics,
    ClientDocuments,
    ClientAssign
  ],
  providers: [MessageService],
  templateUrl: './workspace.html',
  styleUrl: './workspace.scss'
})
export class Workspace {
  private readonly clientSelection = inject(ClientSelectionService);
  private readonly sessionState = inject(SessionStateService);

  // Selected Client
  readonly selectedClient = this.clientSelection.selectedClient;
  readonly clientId = this.clientSelection.selectedClientId;
  readonly clientName = this.clientSelection.selectedClientName;

  readonly editingId = computed(() => this.clientId() ?? 0);

  // Preserve existing Client Management permissions
  readonly canAccessClientManagement = computed(() =>
    this.sessionState.userRole() === UserRole.SuperAdmin
  );

  // Workspace State
  readonly activeTab = signal<WorkspaceTab>('dashboard');
  readonly documents = signal<ClientDocument[]>([]);

  // Workspace Menu Configuration
  readonly menus: WorkspaceMenu[] = [
    {
      id: 'dashboard',
      label: 'My Dashboard',
      icon: 'pi pi-home',
      description: 'Overview of client operations and performance.'
    },
    {
      id: 'demographics',
      label: 'Client Demographics',
      icon: 'pi pi-building',
      description: 'View client information and business details.'
    },
    {
      id: 'production',
      label: 'Production',
      icon: 'pi pi-chart-bar',
      description: 'Manage production activities and daily tasks.'
    },
    {
      id: 'documents',
      label: 'Documents',
      icon: 'pi pi-file',
      description: 'Access client documents and operational files.'
    },
    {
      id: 'workforce',
      label: 'Work Force',
      icon: 'pi pi-users',
      description: 'View assigned employees and workforce details.'
    },
    {
      id: 'issue-reporting',
      label: 'Issue Reporting',
      icon: 'pi pi-flag',
      description: 'Report and track client-related issues.'
    },
    {
      id: 'billing',
      label: 'Billing',
      icon: 'pi pi-wallet',
      description: 'Manage client billing and invoice information.'
    },
    {
      id: 'reports',
      label: 'Reports',
      icon: 'pi pi-chart-line',
      description: 'Access operational and performance reports.'
    }
  ];

  readonly activeMenu = computed(() =>
    this.menus.find(menu => menu.id === this.activeTab())
  );

  // Dashboard Summary
  readonly dashboardCards = [
    {
      label: 'Total Production',
      value: '—',
      icon: 'pi pi-chart-bar',
      color: 'text-purple-600',
      background: 'bg-purple-50'
    },
    {
      label: 'Active Work Force',
      value: '—',
      icon: 'pi pi-users',
      color: 'text-blue-600',
      background: 'bg-blue-50'
    },
    {
      label: 'Open Issues',
      value: '—',
      icon: 'pi pi-flag',
      color: 'text-orange-600',
      background: 'bg-orange-50'
    },
    {
      label: 'Total Documents',
      value: '—',
      icon: 'pi pi-file',
      color: 'text-green-600',
      background: 'bg-green-50'
    }
  ];

  constructor() {
    // Reset workspace when selected client changes
    effect(() => {
      this.clientId();
      this.activeTab.set('dashboard');
      this.documents.set([]);
    });
  }

  // Workspace Tab Navigation
  selectTab(tab: WorkspaceTab): void {
    this.activeTab.set(tab);
  }
}