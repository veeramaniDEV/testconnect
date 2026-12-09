import { Component, DestroyRef, Input, OnChanges, OnInit, SimpleChanges, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, forkJoin } from 'rxjs';
import { InputTextModule } from 'primeng/inputtext';
import { InputNumberModule } from 'primeng/inputnumber';
import { DatePickerModule } from 'primeng/datepicker';
import { SelectModule } from 'primeng/select';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ToastModule } from 'primeng/toast';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ConfirmationService, MessageService } from 'primeng/api';
import { environment } from '../../../../../environments/environment';
import { ExcelExportService } from '../../../../core/downloads/excel-export.service';
import { parseDate, formatDate } from '../../../../shared/utils/date.utils';
import { showMessage } from '../../../../shared/utils/notification.utils';
import { CommonModule } from '@angular/common';
import { startWith } from 'rxjs';
import { ApiResponse } from '../../../../core/auth/models/api-response.model';
import { ButtonModule } from 'primeng/button';
import { ProcessMaster, ProcessOption, ProcessRecord, SubprocessRecord } from '../../../../core/interface/client/client.models';

@Component({
  selector: 'app-client-processes',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    InputTextModule,
    InputNumberModule,
    DatePickerModule,
    SelectModule,
    ToggleSwitchModule,
    TableModule,
    TagModule,
    ToastModule,
    ConfirmDialogModule,
    CommonModule, ButtonModule
  ],
  providers: [MessageService, ConfirmationService],
  templateUrl: './client-processes.html'
})

export class ClientProcesses implements OnInit, OnChanges {

  // Dependencies
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly messages = inject(MessageService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly excelExport = inject(ExcelExportService);

  // Inputs
  @Input() clientId = 0;
  @Input() readOnly = false;

  // State Signals
  readonly processes = signal<ProcessRecord[]>([]);
  readonly subprocesses = signal<SubprocessRecord[]>([]);
  readonly loadingProcesses = signal(false);
  readonly loadingSubprocesses = signal(false);
  readonly savingProcess = signal(false);
  readonly savingSubprocess = signal(false);
  readonly editingProcessId = signal<number | null>(null);
  readonly editingSubprocessId = signal<number | null>(null);
  readonly deleting = signal(false);
  readonly processSearch = signal('');
  readonly subprocessSearch = signal('');
  readonly processOptions = signal<ProcessOption[]>([]);
  readonly loadingProcessOptions = signal(false);

  // Client-Specific Process Options
  readonly clientProcessOptions = computed(() =>
    this.processes()
      .filter(item => item.active === 1)
      .map(item => ({
        label: item.process,
        value: item.compiledId
      }))
  );

  // API Endpoints
  private readonly baseUrl = environment.apiBaseUrl;
  private get processEndpoint(): string {
    return `${this.baseUrl}/api/Clients/${this.clientId}/processes`;
  }
  private get subprocessEndpoint(): string {
    return `${this.baseUrl}/api/Clients/${this.clientId}/subprocesses`;
  }
  private readonly processMasterEndpoint = `${this.baseUrl}/api/process?includeInactive=false`;
  private requestVersion = 0;

  // Process Form
  readonly processForm = this.fb.nonNullable.group({
    processId: [0, [Validators.required, Validators.min(1)]],
    fte: this.fb.control<number | null>(null, Validators.min(0)),
    effDate: this.fb.control<Date | null>(null, Validators.required),
    active: [true],
    terminationDate: this.fb.control<Date | null>(null)
  });

  // Subprocess Form
  readonly subprocessForm = this.fb.nonNullable.group({
    parentId: [0, [Validators.required, Validators.min(1)]],
    subProcess: ['', [
      Validators.required,
      Validators.pattern(/\S/),
      Validators.maxLength(500)
    ]],
    effDate: this.fb.control<Date | null>(null, Validators.required),
    active: [true],
    terminationDate: this.fb.control<Date | null>(null)
  });

  // Computed Data and Filtering
  readonly processNames = computed(() =>
    new Map(this.processes().map(item => [item.compiledId, item.process]))
  );
  readonly filteredProcesses = computed(() => {
    const keyword = this.processSearch().trim().toLowerCase();
    if (!keyword) return this.processes();
    return this.processes().filter(item =>
      [
        item.process,
        item.fte,
        item.effDate,
        item.active === 1 ? 'Active' : 'Inactive'
      ].some(value => String(value ?? '').toLowerCase().includes(keyword))
    );
  });

  readonly filteredSubprocesses = computed(() => {
    const keyword = this.subprocessSearch().trim().toLowerCase();
    if (!keyword) return this.subprocesses();
    return this.subprocesses().filter(item =>
      [
        this.getProcessName(item.parentId),
        item.subProcess,
        item.effDate,
        item.active === 1 ? 'Active' : 'Inactive'
      ].some(value => String(value ?? '').toLowerCase().includes(keyword))
    );
  });

  // Lifecycle
  ngOnInit(): void {
    // Process: Require Termination Date when Status is Inactive.
    this.loadProcessOptions();
    this.processForm.controls.active.valueChanges
      .pipe(
        startWith(this.processForm.controls.active.value),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(active => {
        const control = this.processForm.controls.terminationDate;
        if (active) {
          control.clearValidators();
          control.setValue(null, { emitEvent: false });
          control.markAsUntouched();
        } else {
          control.setValidators(Validators.required);
        }
        control.updateValueAndValidity({ emitEvent: false });
      });

    // Subprocess: Require Termination Date when Status is Inactive.
    this.subprocessForm.controls.active.valueChanges
      .pipe(
        startWith(this.subprocessForm.controls.active.value),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(active => {
        const control = this.subprocessForm.controls.terminationDate;
        if (active) {
          control.clearValidators();
          control.setValue(null, { emitEvent: false });
          control.markAsUntouched();
        } else {
          control.setValidators(Validators.required);
        }
        control.updateValueAndValidity({ emitEvent: false });
      });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['readOnly']) this.applyReadOnly();
    if (changes['clientId']) {
      this.requestVersion++;
      this.cancelProcessEdit();
      this.cancelSubprocessEdit();
      this.processes.set([]);
      this.subprocesses.set([]);
      if (this.clientId > 0) {
        this.loadAll();
      }
    }
  }

  // Form Helpers
  private applyReadOnly(): void {
    if (this.readOnly) {
      this.processForm.disable({ emitEvent: false });
      this.subprocessForm.disable({ emitEvent: false });
    } else {
      this.processForm.enable({ emitEvent: false });
      this.subprocessForm.enable({ emitEvent: false });
    }
  }

  getFieldError(formType: 'process' | 'subprocess', field: string): boolean {
    const control = formType === 'process'
      ? this.processForm.get(field)
      : this.subprocessForm.get(field);
    return !!control && control.invalid && (control.touched || control.dirty);
  }

  getProcessName(psid: number): string {
    return this.processNames().get(psid) ?? '-';
  }

  private getErrorMessage(error: HttpErrorResponse, fallback: string): string {
    return typeof error.error?.message === 'string'
      ? error.error.message
      : fallback;
  }

  // Load Client Data
  loadAll(): void {
    if (this.clientId <= 0) return;
    const clientId = this.clientId;
    const version = this.requestVersion;
    this.loadingProcesses.set(true);
    this.loadingSubprocesses.set(true);
    forkJoin({
      processes: this.http.get<ApiResponse<ProcessRecord[]>>(
        `${this.baseUrl}/api/Clients/${clientId}/processes`,
        { params: { includeInactive: 'false' } }
      ),
      subprocesses: this.http.get<ApiResponse<SubprocessRecord[]>>(
        `${this.baseUrl}/api/Clients/${clientId}/subprocesses`,
        { params: { includeInactive: 'false' } }
      )
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (version === this.requestVersion) {
            this.loadingProcesses.set(false);
            this.loadingSubprocesses.set(false);
          }
        })
      )
      .subscribe({
        next: ({ processes, subprocesses }) => {
          if (version !== this.requestVersion) return;
          if (processes.success && Array.isArray(processes.data)) {
            this.processes.set(processes.data);
          } else {
            showMessage(this.messages, 'error', 'Process Load Failed',
              processes.message || 'Unable to load processes.');
          }
          if (subprocesses.success && Array.isArray(subprocesses.data)) {
            this.subprocesses.set(subprocesses.data);
          } else {
            showMessage(this.messages, 'error', 'Subprocess Load Failed',
              subprocesses.message || 'Unable to load subprocesses.');
          }
        },
        error: (error: HttpErrorResponse) => {
          if (version !== this.requestVersion) return;
          showMessage(this.messages, 'error', 'Load Failed',
            this.getErrorMessage(error, 'Unable to load processes and subprocesses.'));
        }
      });
  }

  loadProcesses(): void {
    if (this.clientId <= 0) return;
    const clientId = this.clientId;
    const version = this.requestVersion;
    this.loadingProcesses.set(true);
    this.http.get<ApiResponse<ProcessRecord[]>>(
      `${this.baseUrl}/api/Clients/${clientId}/processes`,
      { params: { includeInactive: 'false' } }
    )
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (version === this.requestVersion) this.loadingProcesses.set(false);
        })
      )
      .subscribe({
        next: response => {
          if (version !== this.requestVersion) return;
          if (response.success && Array.isArray(response.data)) {
            this.processes.set(response.data);
          } else {
            showMessage(this.messages, 'error', 'Load Failed',
              response.message || 'Unable to load processes.');
          }
        },
        error: (error: HttpErrorResponse) => {
          if (version !== this.requestVersion) return;
          showMessage(this.messages, 'error', 'Load Failed',
            this.getErrorMessage(error, 'Unable to load processes.'));
        }
      });
  }

  loadSubprocesses(): void {
    if (this.clientId <= 0) return;
    const clientId = this.clientId;
    const version = this.requestVersion;
    this.loadingSubprocesses.set(true);
    this.http.get<ApiResponse<SubprocessRecord[]>>(
      `${this.baseUrl}/api/Clients/${clientId}/subprocesses`,
      { params: { includeInactive: 'false' } }
    )
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (version === this.requestVersion) this.loadingSubprocesses.set(false);
        })
      )
      .subscribe({
        next: response => {
          if (version !== this.requestVersion) return;
          if (response.success && Array.isArray(response.data)) {
            this.subprocesses.set(response.data);
          } else {
            showMessage(this.messages, 'error', 'Load Failed',
              response.message || 'Unable to load subprocesses.');
          }
        },
        error: (error: HttpErrorResponse) => {
          if (version !== this.requestVersion) return;
          showMessage(this.messages, 'error', 'Load Failed',
            this.getErrorMessage(error, 'Unable to load subprocesses.'));
        }
      });
  }

  // Process CRUD
  editProcess(compiledId: number): void {
    if (this.readOnly || this.loadingProcesses() || this.savingProcess()) return;
    if (!Number.isSafeInteger(compiledId) || compiledId <= 0) return;
    const clientId = this.clientId;
    const version = this.requestVersion;
    this.loadingProcesses.set(true);
    this.http.get<ApiResponse<ProcessRecord>>(`${this.processEndpoint}/${compiledId}`)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (version === this.requestVersion) this.loadingProcesses.set(false);
        })
      )
      .subscribe({
        next: response => {
          if (version !== this.requestVersion) return;
          if (!response.success || !response.data) {
            showMessage(this.messages, 'error', 'Load Failed',
              response.message || 'Unable to load process.');
            return;
          }
          const data = response.data;
          if (data.clientId !== clientId) {
            showMessage(this.messages, 'error', 'Invalid Process',
              'This process does not belong to the selected client.');
            return;
          }
          const selectedProcess = this.processOptions().find(
            item => item.label.trim().toLowerCase() ===
              (data.process ?? '').trim().toLowerCase()
          );
          this.editingProcessId.set(data.compiledId);
          this.processForm.patchValue({
            processId: selectedProcess?.value ?? 0,
            fte: data.fte ?? null,
            effDate: parseDate(data.effDate),
            active: data.active === 1,
            terminationDate: data.active === 1 ? null : parseDate(data.termDate)
          });
          this.processForm.markAsPristine();
          this.processForm.markAsUntouched();
        },
        error: (error: HttpErrorResponse) => {
          if (version !== this.requestVersion) return;
          showMessage(this.messages, 'error', 'Load Failed',
            this.getErrorMessage(error, 'Unable to load process.'));
        }
      });
  }

  saveProcess(): void {
    if (this.readOnly || this.savingProcess() || this.loadingProcesses() || this.deleting()) return;
    if (!this.validateClient()) return;
    this.processForm.markAllAsTouched();
    if (this.processForm.invalid) {
      showMessage(this.messages, 'warn', 'Validation Required',
        'Please complete the required process fields.');
      return;
    }
    const values = this.processForm.getRawValue();
    const isUpdate = this.editingProcessId() !== null;
    const clientId = this.clientId;
    const version = this.requestVersion;
    const selectedProcess = this.processOptions().find(
      item => item.value === values.processId
    );
    if (!selectedProcess) {
      showMessage(this.messages, 'warn', 'Invalid Process', 'Please select a valid process.');
      return;
    }
    const payload = {
      compiledId: this.editingProcessId() ?? 0,
      clientId: this.clientId,
      process: selectedProcess.label,
      effDate: formatDate(values.effDate),
      fte: values.fte,
      active: values.active ? 1 : 0,
      termDate: values.active ? null : formatDate(values.terminationDate)
    };
    this.savingProcess.set(true);
    this.http.post<ApiResponse<unknown> | null>(this.processEndpoint, payload)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.savingProcess.set(false))
      )
      .subscribe({
        next: response => {
          if (version !== this.requestVersion) return;
          if (response?.success === false) {
            showMessage(this.messages, 'error', 'Save Failed',
              response.message || 'Unable to save process.');
            return;
          }
          showMessage(this.messages, 'success',
            isUpdate ? 'Process Updated' : 'Process Added',
            response?.message || 'Process saved successfully.');
          this.cancelProcessEdit();
          this.loadProcesses();
        },
        error: (error: HttpErrorResponse) => {
          if (version !== this.requestVersion) return;
          showMessage(this.messages, 'error', 'Save Failed',
            this.getErrorMessage(error, 'Unable to save process.'));
        }
      });
  }

  deleteProcess(compiledId: number): void {
    if (this.readOnly || this.deleting() || this.savingProcess()) return;
    if (!Number.isSafeInteger(compiledId) || compiledId <= 0) return;
    const process = this.processes().find(item => item.compiledId === compiledId);
    this.confirmationService.confirm({
      header: 'Delete Process',
      message: `Are you sure you want to delete ${process?.process ?? 'this process'}?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'connect-dialog-delete',
      rejectButtonStyleClass: 'connect-dialog-cancel',
      accept: () => {
        if (this.deleting()) return;
        const version = this.requestVersion;
        this.deleting.set(true);
        this.http.delete<ApiResponse<unknown> | null>(
          `${this.processEndpoint}/${compiledId}`
        )
          .pipe(
            takeUntilDestroyed(this.destroyRef),
            finalize(() => this.deleting.set(false))
          )
          .subscribe({
            next: response => {
              if (version !== this.requestVersion) return;
              if (response?.success === false) {
                showMessage(this.messages, 'error', 'Delete Failed',
                  response.message || 'Unable to delete process.');
                return;
              }
              showMessage(this.messages, 'success', 'Process Deleted',
                response?.message || 'Process deleted successfully.');
              if (this.editingProcessId() === compiledId) this.cancelProcessEdit();
              this.loadAll();
            },
            error: (error: HttpErrorResponse) => {
              if (version !== this.requestVersion) return;
              showMessage(this.messages, 'error', 'Delete Failed',
                this.getErrorMessage(error, 'Unable to delete process.'));
            }
          });
      }
    });
  }

  // Subprocess CRUD
  editSubprocess(compiledId: number): void {
    if (this.readOnly || this.loadingSubprocesses() || this.savingSubprocess()) return;
    if (!Number.isSafeInteger(compiledId) || compiledId <= 0) return;
    const clientId = this.clientId;
    const version = this.requestVersion;
    this.loadingSubprocesses.set(true);
    this.http.get<ApiResponse<SubprocessRecord>>(`${this.subprocessEndpoint}/${compiledId}`)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (version === this.requestVersion) this.loadingSubprocesses.set(false);
        })
      )
      .subscribe({
        next: response => {
          if (version !== this.requestVersion) return;
          if (!response.success || !response.data) {
            showMessage(this.messages, 'error', 'Load Failed',
              response.message || 'Unable to load subprocess.');
            return;
          }
          const data = response.data;
          if (data.clientId !== clientId) {
            showMessage(this.messages, 'error', 'Invalid Subprocess',
              'This subprocess does not belong to the selected client.');
            return;
          }
          this.editingSubprocessId.set(data.compiledId);
          this.subprocessForm.patchValue({
            parentId: data.parentId,
            subProcess: data.subProcess ?? '',
            effDate: parseDate(data.effDate),
            active: data.active === 1,
            terminationDate: data.active === 1 ? null : parseDate(data.termDate)
          });
          this.subprocessForm.markAsPristine();
          this.subprocessForm.markAsUntouched();
        },
        error: (error: HttpErrorResponse) => {
          if (version !== this.requestVersion) return;
          showMessage(this.messages, 'error', 'Load Failed',
            this.getErrorMessage(error, 'Unable to load subprocess.'));
        }
      });
  }

  saveSubprocess(): void {
    if (this.readOnly || this.savingSubprocess() || this.loadingSubprocesses() || this.deleting()) return;
    if (!this.validateClient()) return;
    this.subprocessForm.markAllAsTouched();
    if (this.subprocessForm.invalid) {
      showMessage(this.messages, 'warn', 'Validation Required',
        'Please complete the required subprocess fields.');
      return;
    }
    const values = this.subprocessForm.getRawValue();
    if (!this.clientProcessOptions().some(item => item.value === values.parentId)) {
      showMessage(this.messages, 'warn', 'Invalid Process',
        'Please select a valid process.');
      return;
    }
    const isUpdate = this.editingSubprocessId() !== null;
    const clientId = this.clientId;
    const version = this.requestVersion;
    const payload = {
      compiledId: this.editingSubprocessId() ?? 0,
      clientId: this.clientId,
      parentId: values.parentId,
      subProcess: values.subProcess.trim(),
      active: values.active ? 1 : 0,
      effDate: formatDate(values.effDate),
      termDate: values.active ? null : formatDate(values.terminationDate)
    };
    this.savingSubprocess.set(true);
    this.http.post<ApiResponse<unknown> | null>(this.subprocessEndpoint, payload)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.savingSubprocess.set(false))
      )
      .subscribe({
        next: response => {
          if (version !== this.requestVersion) return;
          if (response?.success === false) {
            showMessage(this.messages, 'error', 'Save Failed',
              response.message || 'Unable to save subprocess.');
            return;
          }
          showMessage(this.messages, 'success',
            isUpdate ? 'Subprocess Updated' : 'Subprocess Added',
            response?.message || 'Subprocess saved successfully.');
          this.cancelSubprocessEdit();
          this.loadSubprocesses();
        },
        error: (error: HttpErrorResponse) => {
          if (version !== this.requestVersion) return;
          showMessage(this.messages, 'error', 'Save Failed',
            this.getErrorMessage(error, 'Unable to save subprocess.'));
        }
      });
  }

  deleteSubprocess(compiledId: number): void {
    if (this.readOnly || this.deleting() || this.savingSubprocess()) return;
    if (!Number.isSafeInteger(compiledId) || compiledId <= 0) return;
    const subprocess = this.subprocesses().find(item => item.compiledId === compiledId);
    this.confirmationService.confirm({
      header: 'Delete Subprocess',
      message: `Are you sure you want to delete ${subprocess?.subProcess ?? 'this subprocess'}?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'connect-dialog-delete',
      rejectButtonStyleClass: 'connect-dialog-cancel',
      accept: () => {
        if (this.deleting()) return;
        const version = this.requestVersion;
        this.deleting.set(true);
        this.http.delete<ApiResponse<unknown> | null>(
          `${this.subprocessEndpoint}/${compiledId}`
        )
          .pipe(
            takeUntilDestroyed(this.destroyRef),
            finalize(() => this.deleting.set(false))
          )
          .subscribe({
            next: response => {
              if (version !== this.requestVersion) return;
              if (response?.success === false) {
                showMessage(this.messages, 'error', 'Delete Failed',
                  response.message || 'Unable to delete subprocess.');
                return;
              }
              showMessage(this.messages, 'success', 'Subprocess Deleted',
                response?.message || 'Subprocess deleted successfully.');
              if (this.editingSubprocessId() === compiledId) this.cancelSubprocessEdit();
              this.loadSubprocesses();
            },
            error: (error: HttpErrorResponse) => {
              if (version !== this.requestVersion) return;
              showMessage(this.messages, 'error', 'Delete Failed',
                this.getErrorMessage(error, 'Unable to delete subprocess.'));
            }
          });
      }
    });
  }

  // Validation and Reset Helpers
  private validateClient(): boolean {
    if (Number.isSafeInteger(this.clientId) && this.clientId > 0) return true;
    showMessage(this.messages, 'warn', 'Client Required',
      'Please save Client Demographics before adding processes.');
    return false;
  }

  cancelProcessEdit(): void {
    this.editingProcessId.set(null);
    this.processForm.reset({
      processId: 0,
      fte: null,
      effDate: null,
      active: true,
      terminationDate: null
    });
    this.applyReadOnly();
  }

  cancelSubprocessEdit(): void {
    this.editingSubprocessId.set(null);
    this.subprocessForm.reset({
      parentId: 0,
      subProcess: '',
      effDate: null,
      active: true,
      terminationDate: null
    });
    this.applyReadOnly();
  }

  // Search Handlers
  onProcessSearch(value: string): void {
    this.processSearch.set(value ?? '');
  }

  onSubprocessSearch(value: string): void {
    this.subprocessSearch.set(value ?? '');
  }

  // Excel Export
  async exportProcesses(): Promise<void> {
    const data = this.filteredProcesses();
    if (!data.length) {
      showMessage(this.messages, 'warn', 'No Data', 'No processes available to export.');
      return;
    }
    try {
      await this.excelExport.export({
        fileName: `CONNECT_Client_Processes_${this.clientId}.xlsx`,
        sheetName: 'Processes',
        columns: [
          { header: 'Process', key: 'process', width: 35 },
          { header: 'FTE', key: 'fte', width: 15, type: 'number' },
          { header: 'Effective Date', key: 'effDate', width: 20, type: 'date' },
          { header: 'Status', key: 'active', width: 15, type: 'number' }
        ],
        data
      });
    } catch (error) {
      console.error('Process Excel export failed:', error);
      showMessage(this.messages, 'error', 'Export Failed', 'Unable to export processes.');
    }
  }

  async exportSubprocesses(): Promise<void> {
    const data = this.filteredSubprocesses().map(item => ({
      process: this.getProcessName(item.parentId),
      subProcess: item.subProcess,
      effDate: item.effDate,
      active: item.active
    }));
    if (!data.length) {
      showMessage(this.messages, 'warn', 'No Data', 'No subprocesses available to export.');
      return;
    }
    try {
      await this.excelExport.export({
        fileName: `CONNECT_Client_Subprocesses_${this.clientId}.xlsx`,
        sheetName: 'Subprocesses',
        columns: [
          { header: 'Process', key: 'process', width: 35 },
          { header: 'Subprocess', key: 'subProcess', width: 35 },
          { header: 'Effective Date', key: 'effDate', width: 20, type: 'date' },
          { header: 'Status', key: 'active', width: 15, type: 'number' }
        ],
        data
      });
    } catch (error) {
      console.error('Subprocess Excel export failed:', error);
      showMessage(this.messages, 'error', 'Export Failed', 'Unable to export subprocesses.');
    }
  }

  // Process Master Lookup
  loadProcessOptions(): void {
    this.loadingProcessOptions.set(true);
    this.http.get<ApiResponse<ProcessMaster[]>>(this.processMasterEndpoint)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingProcessOptions.set(false))
      )
      .subscribe({
        next: response => {
          if (response.success && Array.isArray(response.data)) {
            this.processOptions.set(
              response.data.map(item => ({
                label: item.processName,
                value: item.id
              }))
            );
          } else {
            showMessage(
              this.messages,
              'error',
              'Load Failed',
              response.message || 'Unable to load process options.'
            );
          }
        },
        error: (error: HttpErrorResponse) => {
          showMessage(
            this.messages,
            'error',
            'Load Failed',
            error.error?.message || 'Unable to load process options.'
          );
        }
      });
  }
}
