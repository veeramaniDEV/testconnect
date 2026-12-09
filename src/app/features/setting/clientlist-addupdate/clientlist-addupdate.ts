import { Component, OnInit, ViewChild, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';
import { ClientDemographics } from './client-demographics/client-demographics';
import { ClientContacts } from './client-contacts/client-contacts';
import { ClientProcesses } from './client-processes/client-processes';
import { ClientActivities } from './client-activities/client-activities';
import { ClientDocuments } from './client-documents/client-documents';
import { ButtonModule } from 'primeng/button';
import { ClientActivity, ClientDocument, ClientProcess, ClientSubprocess } from '../../../core/interface/client/client.models';
import { SpliAgency } from "./spli-agency/spli-agency";
import { ClientAssign } from "../client-assign/client-assign";

@Component({
  selector: 'app-clientlist-addupdate',
  standalone: true,
  imports: [
    ToastModule,
    ClientDemographics,
    ClientContacts,
    ClientProcesses,
    ClientActivities,
    ClientDocuments,
    ButtonModule,
    SpliAgency,
    ClientAssign
  ],
  providers: [MessageService],
  templateUrl: './clientlist-addupdate.html'
})

export class ClientlistAddupdate implements OnInit {
  // Dependencies
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly messages = inject(MessageService);

  // Child Components
  @ViewChild(ClientDemographics) demographicsComponent?: ClientDemographics;

  // State Signals
  readonly currentStep = signal(0);
  readonly isEditMode = signal(false);
  readonly isViewMode = signal(false);
  readonly isSubmitting = signal(false);
  readonly clientName = signal('');

  editingId = 0;

  // Wizard Steps
  steps = [
    { label: 'Client Demographics', icon: 'pi pi-building' },
    { label: 'Client Contact', icon: 'pi pi-address-book' },
    { label: 'Processes', icon: 'pi pi-sitemap' },
    { label: 'Activities', icon: 'pi pi-calendar' },
    { label: 'Documents', icon: 'pi pi-file' },
    { label: 'Workforce', icon: 'pi pi-users' }
  ];

  // ==================== SPLI Agency Step ====================
  private updateClientSteps(): void {
    const isSpli = this.editingId === 6;

    this.steps = this.steps.map((step, index) =>
      index === 3
        ? {
          label: isSpli ? 'Agencies' : 'Activities',
          icon: isSpli ? 'pi pi-building' : 'pi pi-calendar'
        }
        : step
    );
  }

  // Data Signals
  readonly processes = signal<ClientProcess[]>([]);
  readonly subprocesses = signal<ClientSubprocess[]>([]);
  readonly activities = signal<ClientActivity[]>([]);
  readonly documents = signal<ClientDocument[]>([]);

  // Initialization
  ngOnInit(): void {
    this.isViewMode.set(this.route.snapshot.queryParamMap.get('mode') === 'view');

    const idParam = this.route.snapshot.paramMap.get('id');
    if (!idParam) return;

    const id = Number(idParam);
    if (!Number.isSafeInteger(id) || id <= 0) {
      this.showMessage('error', 'Invalid Client', 'Invalid client ID.');
      return;
    }

    this.editingId = id;
    this.isEditMode.set(true);
    this.updateClientSteps();
  }

  // Step Validation
  private validateStep(step: number): boolean {
    if (this.isViewMode() || step !== 0) return true;

    const child = this.demographicsComponent;
    if (!child || child.isLoading()) return false;

    const form = child.demographicsForm;
    form.markAllAsTouched();

    if (form.invalid) {
      this.showMessage(
        'warn',
        'Validation Required',
        'Please complete all required client demographics fields.'
      );
      return false;
    }

    this.clientName.set(form.getRawValue().clientName.trim());
    return true;
  }

  // Step Navigation
  // Next Step
  nextStep(): void {
    if (!this.canNavigateNext()) return;
    if (!this.validateStep(this.currentStep())) return;
    this.currentStep.update(step =>
      Math.min(step + 1, this.steps.length - 1)
    );
  }

  previousStep(): void {
    if (this.isSubmitting()) return;
    this.currentStep.update(step => Math.max(0, step - 1));
  }

  // Navigate by Clicking Any Step
  goToStep(step: number): void {
    if (this.isSubmitting()) return;
    if (step < 0 || step >= this.steps.length) return;

    const current = this.currentStep();
    if (step === current) return;

    // Previous steps - always allowed
    if (step < current) {
      this.currentStep.set(step);
      return;
    }

    // Forward navigation - follow Next button enabled condition
    if (!this.canNavigateNext()) return;

    // Validate current step before navigating
    if (!this.validateStep(current)) return;

    // Allow direct navigation to any future step
    this.currentStep.set(step);
  }

  // Client Save / Update
  async saveClient(): Promise<void> {
    if (this.isSubmitting() || this.isViewMode()) return;

    const demographics = this.demographicsComponent;
    if (!demographics) return;

    this.isSubmitting.set(true);

    try {
      await demographics.saveClient();
    } finally {
      this.isSubmitting.set(false);
    }
  }

  async updateDemographics(): Promise<void> {
    if (!this.isEditMode() || this.isViewMode() || this.isSubmitting()) return;
    if (!this.validateStep(0)) return;

    const child = this.demographicsComponent;
    if (!child) return;

    this.isSubmitting.set(true);

    try {
      await child.saveClient();
    } finally {
      this.isSubmitting.set(false);
    }
  }

  // ==================== Client Created Callback ====================
  onClientCreated(clientId: number): void {
    if (!Number.isSafeInteger(clientId) || clientId <= 0) return;

    this.editingId = clientId;
    this.isEditMode.set(true);
    this.updateClientSteps();
  }

  // Navigation Actions
  cancel(): void {
    if (this.isSubmitting()) return;
    void this.router.navigateByUrl('/app/connect/setting/client-management');
  }

  finish(): void {
    if (this.isSubmitting()) return;
    void this.router.navigateByUrl('/app/connect/setting/client-management');
  }

  // Notification Helper
  private showMessage(
    severity: 'success' | 'warn' | 'error',
    summary: string,
    detail: string
  ): void {
    this.messages.add({ severity, summary, detail, life: 1000 });
  }

  // Step Navigation Validation
  canNavigateNext(): boolean {
    if (this.isSubmitting()) return false;

    if (this.currentStep() === 0) {
      return this.isViewMode() || this.editingId > 0;
    }

    return this.currentStep() < this.steps.length - 1;
  }
}
