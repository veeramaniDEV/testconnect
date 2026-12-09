import { Component, DestroyRef, Input, OnChanges, OnInit, SimpleChanges, computed, inject, input, model, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, forkJoin } from 'rxjs';
import { TableModule } from 'primeng/table';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { DatePickerModule } from 'primeng/datepicker';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { ToastModule } from 'primeng/toast';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ConfirmationService, MessageService } from 'primeng/api';
import { environment } from '../../../../../environments/environment';
import { ExcelExportService } from '../../../../core/downloads/excel-export.service';
import { formatDate, parseDate } from '../../../../shared/utils/date.utils';
import { showMessage } from '../../../../shared/utils/notification.utils';
import { ApiResponse } from '../../../../core/auth/models/api-response.model';
import { ButtonModule } from 'primeng/button';
import { ActivityRecord, ActivityRow, ClientProcess, ClientSubprocess, FrequencyMaster, ProcessMaster, SubprocessRecord } from '../../../../core/interface/client/client-activities.models';

type Option<T extends string | number> = { label: string; value: T };

@Component({
  selector: 'app-client-activities',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, TableModule, InputTextModule, SelectModule,
    DatePickerModule, ToggleSwitchModule, ToastModule, ConfirmDialogModule, ButtonModule],
  providers: [MessageService, ConfirmationService],
  templateUrl: './client-activities.html'
})

export class ClientActivities implements OnInit, OnChanges {

  // Dependencies
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly messages = inject(MessageService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly excelExport = inject(ExcelExportService);

  // API Endpoints
  private readonly baseUrl = environment.apiBaseUrl;
  private readonly clientsUrl = `${this.baseUrl}/api/Clients`;
  private get activitiesUrl(): string { return `${this.clientsUrl}/${this.clientId}/activities`; }
  private requestVersion = 0;

  // Component Inputs
  @Input() clientId = 0;
  @Input() readOnly = false;
  readonly clientName = input<string>('New Client');
  readonly activities = model<any[]>([]);

  // UI State
  readonly isEditing = signal(false);
  readonly editingId = signal<number | null>(null);
  readonly searchText = signal('');
  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly isDeleting = signal(false);
  readonly isLoadingOptions = signal(false);

  // Dropdown State
  readonly processOptions = signal<Option<number>[]>([]);
  readonly frequencyOptions = signal<Option<string>[]>([]);
  private readonly clientProcesses = signal<ClientProcess[]>([]);
  private readonly clientSubprocesses = signal<ClientSubprocess[]>([]);
  private readonly masterProcesses = signal<ProcessMaster[]>([]);
  readonly selectedProcess = signal<number | null>(null);

  // Activity Form
  readonly activityForm = this.fb.nonNullable.group({
    process: [0, [Validators.required, Validators.min(1)]],
    subprocess: [0, [Validators.required, Validators.min(1)]],
    activityName: ['', Validators.required],
    frequency: ['', Validators.required],
    description: ['', Validators.required],
    effectiveDate: this.fb.control<Date | null>(null, Validators.required),
    active: [true],
    terminationDate: this.fb.control<Date | null>(null),
    turnAroundTime: ['', Validators.required],
    accuracy: ['', [Validators.required, Validators.pattern(/^\d+(\.\d+)?$/)]],
    standardTime: [false],
    stdTime: [''],
    fte: this.fb.control<number | null>(null, [Validators.required, Validators.min(0)]),
    bulkEntry: [false],
    auditBilling: [false],
    clientSpoc1: ['', Validators.required],
    clientSpoc2: [''],
    clientSpoc3: ['']
  });

  // Computed Options
  readonly subprocessOptions = computed(() =>
    this.clientSubprocesses().map(item => ({
      label: item.subProcess,
      value: item.compiledId
    }))
  );
  readonly filteredActivities = computed(() => {
    const term = this.searchText().trim().toLowerCase();
    if (!term) return this.activities() as ActivityRow[];
    return (this.activities() as ActivityRow[]).filter(item => [
      item.clientName, item.process, item.subprocess, item.activityName, item.frequency,
      item.description, item.createdBy, item.effectiveDate
    ].some(value => String(value ?? '').toLowerCase().includes(term)));
  });

  // Lifecycle
  ngOnInit(): void {
    this.loadFrequencyOptions();
    this.activityForm.controls.process.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(processId => {
        const selectedId = Number(processId) || 0;
        this.selectedProcess.set(selectedId);
        this.activityForm.controls.subprocess.setValue(0, { emitEvent: false });
        this.clientSubprocesses.set([]);
        if (selectedId <= 0 || this.clientId <= 0) return;
        const selectedProcess = this.clientProcesses().find(
          item => item.compiledId === selectedId
        );
        if (!selectedProcess) return;
        const masterProcess = this.masterProcesses().find(
          item => item.processName.trim().toLowerCase() ===
            selectedProcess.process.trim().toLowerCase()
        );
        const parentId = masterProcess?.id ?? selectedProcess.psid;
        if (parentId && parentId > 0) {
          this.loadSubprocesses(parentId);
        }
      });
    this.activityForm.controls.process.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(processId => {
        const selectedId = Number(processId) || 0;
        this.selectedProcess.set(selectedId);
        this.activityForm.controls.subprocess.setValue(0, { emitEvent: false });
        this.clientSubprocesses.set([]);
        if (selectedId <= 0 || this.clientId <= 0) return;
        this.loadSubprocesses(selectedId);
      });
    // Termination Date Validation
    this.activityForm.controls.active.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(active => {
        this.updateTerminationDateValidation(active);
      });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['readOnly']) this.applyReadOnly();
    if (changes['clientId']) {
      this.requestVersion++;
      this.resetForm();
      this.activities.set([]);
      this.processOptions.set([]);
      this.clientProcesses.set([]);
      this.clientSubprocesses.set([]);
      if (this.clientId > 0) {
        this.loadDropdowns();
        this.loadActivities();
      }
    }

    this.activityForm.controls.standardTime.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(enabled => this.updateStandardTimeValidation(enabled));

    this.updateStandardTimeValidation(this.activityForm.controls.standardTime.value);
  }

  // UI Helpers
  private applyReadOnly(): void {
    if (this.readOnly) this.activityForm.disable({ emitEvent: false });
    else this.activityForm.enable({ emitEvent: false });
  }

  private showError(error: HttpErrorResponse, fallback: string): void {
    showMessage(this.messages, 'error', 'Request Failed', error.error?.message || fallback);
  }

  private updateTerminationDateValidation(active: boolean): void {
    const control = this.activityForm.controls.terminationDate;

    if (active) {
      control.clearValidators();
      control.setValue(null, { emitEvent: false });
    } else {
      control.setValidators(Validators.required);
    }

    control.updateValueAndValidity({ emitEvent: false });
  }

  private updateStandardTimeValidation(enabled: boolean): void {
    const control = this.activityForm.controls.stdTime;

    if (enabled) {
      control.setValidators([
        Validators.required,
        Validators.pattern(/^([01]\d|2[0-3]):[0-5]\d$/)
      ]);
    } else {
      control.clearValidators();
      control.setValue('', { emitEvent: false });
    }

    control.updateValueAndValidity({ emitEvent: false });
  }

  // Dropdown API
  private loadDropdowns(): void {
    const version = this.requestVersion;
    this.isLoadingOptions.set(true);
    forkJoin({
      processes: this.http.get<ApiResponse<ClientProcess[]>>(`${this.clientsUrl}/${this.clientId}/processes`,
        { params: { includeInactive: 'false' } }),
      subprocesses: this.http.get<ApiResponse<ClientSubprocess[]>>(`${this.clientsUrl}/${this.clientId}/subprocesses`,
        { params: { includeInactive: 'false' } }),
      masters: this.http.get<ApiResponse<ProcessMaster[]>>(`${this.baseUrl}/api/process`,
        { params: { includeInactive: 'false' } })
    }).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => {
      if (version === this.requestVersion) this.isLoadingOptions.set(false);
    })).subscribe({
      next: ({ processes, subprocesses, masters }) => {
        if (version !== this.requestVersion) return;
        if (!processes.success || !subprocesses.success || !masters.success) {
          showMessage(this.messages, 'error', 'Load Failed', 'Unable to load activity dropdowns.');
          return;
        }
        this.clientProcesses.set(processes.data ?? []);
        this.clientSubprocesses.set(subprocesses.data ?? []);
        this.masterProcesses.set(masters.data ?? []);
        this.processOptions.set((processes.data ?? []).filter(p => p.active === 1)
          .map(p => ({ label: p.process, value: p.compiledId })));
      },
      error: error => this.showError(error, 'Unable to load activity dropdowns.')
    });
  }

  loadSubprocesses(parentId: number): void {
    this.clientSubprocesses.set([]);
    if (this.clientId <= 0 || parentId <= 0) return;
    this.http.get<ApiResponse<SubprocessRecord[]>>(
      `${this.baseUrl}/api/Clients/${this.clientId}/subprocesses`,
      {
        params: {
          parentId: String(parentId),
          includeInactive: 'false'
        }
      }
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {
          if (response.success && Array.isArray(response.data)) {
            this.clientSubprocesses.set(response.data);
          } else {
            showMessage(
              this.messages,
              'error',
              'Load Failed',
              response.message || 'Unable to load subprocesses.'
            );
          }
        },
        error: (error: HttpErrorResponse) => {
          showMessage(
            this.messages,
            'error',
            'Load Failed',
            error.error?.message || 'Unable to load subprocesses.'
          );
        }
      });
  }

  // Frequency API
  private loadFrequencyOptions(): void {
    this.http.get<ApiResponse<FrequencyMaster[]>>(`${this.baseUrl}/api/miscellaneous`,
      { params: { masterType: 'Client_Frequency', includeInactive: 'false' } })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: response => {
          if (response.success && Array.isArray(response.data)) {
            this.frequencyOptions.set(response.data.filter(item => item.isActive)
              .map(item => ({ label: item.masterName, value: item.masterName })));
          } else showMessage(this.messages, 'error', 'Load Failed', response.message || 'Unable to load frequencies.');
        },
        error: error => this.showError(error, 'Unable to load frequencies.')
      });
  }

  // Activity Mapping
  private toRow(record: ActivityRecord): ActivityRow {
    return {
      ...record,
      id: record.aid,
      process: record.processName ?? this.clientProcesses().find(p => p.compiledId === record.processId)?.process ?? '',
      subprocess: record.subProcessName ?? this.clientSubprocesses().find(p => p.compiledId === record.subProcessId)?.subProcess ?? '',
      effectiveDate: record.effDate,
      createdBy: record.addedById ?? null,
      createdDate: record.addedDate ?? null
    };
  }

  // Activity List API
  loadActivities(): void {
    if (this.clientId <= 0) return;
    const version = this.requestVersion;
    this.isLoading.set(true);
    this.http.get<ApiResponse<ActivityRecord[]>>(`${this.clientsUrl}/${this.clientId}/activities`,
      { params: { includeInactive: 'false' } })
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => {
        if (version === this.requestVersion) this.isLoading.set(false);
      })).subscribe({
        next: response => {
          if (version !== this.requestVersion) return;
          if (response.success && Array.isArray(response.data)) {
            this.activities.set(response.data.map(record => this.toRow(record)));
          } else showMessage(this.messages, 'error', 'Load Failed', response.message || 'Unable to load activities.');
        },
        error: error => this.showError(error, 'Unable to load activities.')
      });
  }

  // Form Validation
  getFieldError(field: string): boolean {
    const control = this.activityForm.get(field);
    return !!control && control.invalid && (control.touched || control.dirty);
  }

  // Save Activity
  saveActivity(): void {
    if (this.readOnly || this.isSaving() || this.isLoading() || this.clientId <= 0) return;
    this.activityForm.markAllAsTouched();
    if (this.activityForm.invalid) {
      showMessage(this.messages, 'warn', 'Validation Required', 'Please complete all required activity fields.');
      return;
    }
    const values = this.activityForm.getRawValue();
    const accuracy = Number(values.accuracy);
    if (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 100) {
      showMessage(this.messages, 'warn', 'Invalid Accuracy', 'Accuracy must be between 0 and 100.');
      return;
    }
    const version = this.requestVersion;
    const updating = this.editingId() !== null;
    const payload = {
      aid: this.editingId() ?? 0,
      clientId: this.clientId,
      processId: values.process,
      subProcessId: values.subprocess,
      activityName: values.activityName.trim(),
      frequency: values.frequency || null,
      description: values.description.trim() || null,
      effDate: formatDate(values.effectiveDate),
      active: values.active ? 1 : 0,
      termDate: values.active ? null : formatDate(values.terminationDate),
      slaTat: values.turnAroundTime.trim() || null,
      slaAccuracy: accuracy,
      isStdTime: values.standardTime ? 1 : 0,
      stdTime: values.standardTime ? values.stdTime.trim() : null,
      fte: values.fte == null ? null : String(values.fte),
      bulkTime: values.bulkEntry ? 1 : 0,
      auditBilling: values.auditBilling ? 1 : 0,
      clientSpocOne: values.clientSpoc1.trim() || null,
      clientSpocTwo: values.clientSpoc2.trim() || null,
      clientSpocThree: values.clientSpoc3.trim() || null
    };
    this.isSaving.set(true);
    this.http.post<ApiResponse<unknown> | null>(this.activitiesUrl, payload)
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.isSaving.set(false)))
      .subscribe({
        next: response => {
          if (version !== this.requestVersion) return;
          if (response?.success === false) {
            showMessage(this.messages, 'error', 'Save Failed', response.message || 'Unable to save activity.');
            return;
          }
          showMessage(this.messages, 'success', updating ? 'Activity Updated' : 'Activity Added',
            response?.message || 'Activity saved successfully.');
          this.resetForm();
          this.loadActivities();
        },
        error: error => this.showError(error, 'Unable to save activity.')
      });
  }

  // Edit Activity
  editActivity(activity: ActivityRow): void {
    if (this.readOnly || this.isLoading() || this.isSaving() || this.isDeleting()) return;
    const aid = activity.aid ?? activity.id;
    if (!Number.isSafeInteger(aid) || aid <= 0) return;
    const version = this.requestVersion;
    this.isLoading.set(true);
    this.http.get<ApiResponse<ActivityRecord>>(`${this.activitiesUrl}/${aid}`)
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => {
        if (version === this.requestVersion) this.isLoading.set(false);
      })).subscribe({
        next: response => {
          if (version !== this.requestVersion) return;
          if (!response.success || !response.data || response.data.clientId !== this.clientId) {
            showMessage(this.messages, 'error', 'Load Failed', 'Unable to load the selected activity.');
            return;
          }
          const data = response.data;
          this.editingId.set(data.aid);
          this.selectedProcess.set(data.processId);
          this.activityForm.patchValue({
            process: data.processId,
            subprocess: data.subProcessId,
            activityName: data.activityName ?? '',
            frequency: data.frequency ?? '',
            description: data.description ?? '',
            effectiveDate: parseDate(data.effDate),
            active: data.active === 1,
            terminationDate: data.active === 1 ? null : parseDate(data.termDate),
            turnAroundTime: data.slaTat ?? '',
            accuracy: data.slaAccuracy == null ? '' : String(data.slaAccuracy),
            standardTime: data.isStdTime === 1,
            stdTime: data.stdTime ?? '',
            fte: data.fte == null || data.fte === '' ? null : Number(data.fte),
            bulkEntry: data.bulkTime === 1,
            auditBilling: data.auditBilling === 1,
            clientSpoc1: data.clientSpocOne ?? '',
            clientSpoc2: data.clientSpocTwo ?? '',
            clientSpoc3: data.clientSpocThree ?? ''
          }, { emitEvent: false });

          this.updateStandardTimeValidation(data.isStdTime === 1);
          this.updateTerminationDateValidation(data.active === 1);
          this.isEditing.set(true);
          this.activityForm.markAsPristine();
          this.activityForm.markAsUntouched();
        },
        error: error => this.showError(error, 'Unable to load activity details.')
      });
  }

  // Delete Activity
  deleteActivity(activity: ActivityRow): void {
    if (this.readOnly || this.isDeleting() || this.isSaving()) return;
    const aid = activity.aid ?? activity.id;
    if (!Number.isSafeInteger(aid) || aid <= 0) return;
    this.confirmationService.confirm({
      header: 'Delete Activity',
      message: `Are you sure you want to delete "${activity.activityName}"?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'connect-dialog-delete',
      rejectButtonStyleClass: 'connect-dialog-cancel',
      accept: () => {
        const version = this.requestVersion;
        this.isDeleting.set(true);
        this.http.delete<ApiResponse<unknown> | null>(`${this.activitiesUrl}/${aid}`)
          .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.isDeleting.set(false)))
          .subscribe({
            next: response => {
              if (version !== this.requestVersion) return;
              if (response?.success === false) {
                showMessage(this.messages, 'error', 'Delete Failed', response.message || 'Unable to delete activity.');
                return;
              }
              if (this.editingId() === aid) this.resetForm();
              showMessage(this.messages, 'success', 'Activity Deleted', response?.message || 'Activity deleted successfully.');
              this.loadActivities();
            },
            error: error => this.showError(error, 'Unable to delete activity.')
          });
      }
    });
  }

  // Form Reset
  resetForm(): void {
    this.activityForm.reset({
      process: 0,
      subprocess: 0,
      activityName: '',
      frequency: '',
      description: '',
      effectiveDate: null,
      active: true,
      terminationDate: null,
      turnAroundTime: '',
      accuracy: '',
      standardTime: false,
      stdTime: '',
      fte: null,
      bulkEntry: false,
      auditBilling: false,
      clientSpoc1: '',
      clientSpoc2: '',
      clientSpoc3: ''
    }, { emitEvent: false });

    // Add here
    this.updateStandardTimeValidation(false);
    this.updateTerminationDateValidation(true);

    this.selectedProcess.set(null);
    this.isEditing.set(false);
    this.editingId.set(null);
    this.applyReadOnly();
  }

  // Excel Export
  async exportExcel(): Promise<void> {
    const data = this.filteredActivities();
    if (!data.length) {
      showMessage(this.messages, 'warn', 'No Records', 'No activities available to export.');
      return;
    }
    try {
      await this.excelExport.export({
        fileName: `CONNECT_Client_Activities_${this.clientId}.xlsx`,
        sheetName: 'Activities',
        columns: [
          { header: 'Client', key: 'clientName', width: 30 },
          { header: 'Process', key: 'process', width: 30 },
          { header: 'Subprocess', key: 'subprocess', width: 30 },
          { header: 'Activity Name', key: 'activityName', width: 35 },
          { header: 'Frequency', key: 'frequency', width: 18 },
          { header: 'Description', key: 'description', width: 40 },
          { header: 'Effective Date', key: 'effectiveDate', width: 20, type: 'date' },
          { header: 'Status', key: 'active', width: 12, type: 'number' },
          { header: 'SLA TAT', key: 'slaTat', width: 22 },
          { header: 'SLA Accuracy', key: 'slaAccuracy', width: 18, type: 'number' },
          { header: 'FTE', key: 'fte', width: 15 },
          { header: 'Client SPOC 1', key: 'clientSpocOne', width: 25 }
        ],
        data
      });
    } catch (error) {
      console.error('Activity Excel export failed:', error);
      showMessage(this.messages, 'error', 'Export Failed', 'Unable to export activities.');
    }
  }
}
