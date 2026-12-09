import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { CheckboxModule } from 'primeng/checkbox';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { ToastModule } from 'primeng/toast';
import { finalize, Observable } from 'rxjs';
import { SoftSkillsService } from '../../../core/services/soft-skills.service';

export interface ServiceResultInfo<T> {
  data: T;
  success: boolean;
  message: string;
  statusCode: number;
  errors?: string[];
}

export interface SoftSkillsProcess {
  vId: number;
  training: string;
  active: number | null;
}

export interface SoftSkillsProcessRequest {
  vId: number;
  training: string;
}

export type SoftSkillsProcessSaveResponse = SoftSkillsProcess;

export interface SoftSkillsModule {
  vId: number;
  training: string;
  processTraining: number | null;
  parentId: number | null;
  active: number | null;
}

export interface SoftSkillsModuleRequest {
  vId: number;
  processId: number;
  training: string;
}

export interface SoftSkillsModuleSaveResponse {
  vId: number;
  isCreated: boolean;
}

export interface SoftSkillsSubprocess {
  vId: number;
  training: string;
  processTraining: number | null;
  parentId: number | null;
  path: string | null;
  videoId: string | null;
  vFlag: number | null;
  orderId: number | null;
  active: number | null;
}

export interface SoftSkillsSubprocessRequest {
  vId: number;
  processId: number;
  moduleId: number | null;
  training: string;
  isVideo: boolean;
  videoId: string | null;
}

export interface SoftSkillsSubprocessResult {
  vId: number;
  resultCode: number;
}

export interface SoftSkillsSubprocessSaveResponse {
  vId: number;
  isCreated: boolean;
  resultCode: number;
}

export type TrainingSettingMode = 'process' | 'module' | 'subprocess';

export interface TrainingSettingRow {
  vId: number;
  training: string;
  active?: number | null;
  processTraining?: number | null;
  parentId?: number | null;
  path?: string | null;
  videoId?: string | null;
  vFlag?: number | null;
  orderId?: number | null;
}

export interface SoftSkillsSlide {
  slideNumber: number;
  imageUrl: string;
}

export type SoftSkillsSaveResponse = SoftSkillsProcessSaveResponse | SoftSkillsModuleSaveResponse | SoftSkillsSubprocessSaveResponse;

@Component({
  selector: 'app-training-setting',
  standalone: true,
  imports: [ReactiveFormsModule, SelectModule, TableModule, InputTextModule, CheckboxModule, ToastModule, ConfirmDialogModule],
  providers: [MessageService, ConfirmationService],
  templateUrl: './training-setting.html'
})
export class TrainingSetting implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly service = inject(SoftSkillsService);
  private readonly messages = inject(MessageService);
  private readonly confirmationService = inject(ConfirmationService);

  readonly mode = signal<TrainingSettingMode>('process');
  readonly processes = signal<SoftSkillsProcess[]>([]);
  readonly modules = signal<SoftSkillsModule[]>([]);
  readonly subprocesses = signal<SoftSkillsSubprocess[]>([]);
  readonly loading = signal(false);
  readonly loadingProcesses = signal(false);
  readonly loadingModules = signal(false);
  readonly saving = signal(false);
  readonly deleting = signal(false);
  readonly deletingId = signal<number | null>(null);
  readonly tableLoading = computed(() => this.mode() === 'process'
    ? this.loadingProcesses()
    : this.mode() === 'module'
      ? this.loadingModules() || this.loadingProcesses()
      : this.loading() || this.loadingModules() || this.loadingProcesses());

  private listRequestVersion = 0;
  private processRequestVersion = 0;
  private moduleRequestVersion = 0;

  readonly form = this.fb.group({
    vId: this.fb.nonNullable.control(0),
    processId: this.fb.nonNullable.control(0),
    moduleId: this.fb.control<number | null>(null),
    training: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(200)]),
    isVideo: this.fb.nonNullable.control(false),
    videoId: this.fb.nonNullable.control('')
  });

  readonly selectedProcessId = signal(0);
  readonly processModules = computed<SoftSkillsModule[]>(() => {
    const processId = this.selectedProcessId();
    if (processId <= 0) return [];
    return this.modules()
      .filter(module => module.processTraining === processId)
      .sort((a, b) => a.training.localeCompare(b.training));
  });

  readonly tableSearch = signal('');
  readonly page = signal(1);
  readonly pageSize = signal(10);
  readonly pageSizeOptions = [10, 25, 50, 100];

  onTableSearch(value: string): void {
    this.tableSearch.set(value);
    this.page.set(1);
  }

  changePageSize(value: string): void {
    const next = Number(value);
    if (!this.pageSizeOptions.includes(next)) return;
    this.pageSize.set(next);
    this.page.set(1);
  }

  goToPage(value: number): void {
    if (value < 1 || value > this.totalPages() || this.tableLoading()) return;
    this.page.set(value);
  }

  readonly rows = computed<TrainingSettingRow[]>(() => {
    switch (this.mode()) {
      case 'process': return this.processes();
      case 'module': return this.modules();
      case 'subprocess': return this.subprocesses();
    }
  });

  readonly filteredRows = computed(() => {
    const term = this.tableSearch().trim().toLocaleLowerCase();
    const records = this.rows();
    if (!term) return records;
    return records.filter(item => [
      String(item.vId),
      item.training,
      this.getProcessName(item.processTraining),
      this.getModuleName(item),
      item.vFlag === 1 ? 'yes' : 'no'
    ].some(value => value?.toLocaleLowerCase().includes(term)));
  });

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.filteredRows().length / this.pageSize())));
  readonly displayedPage = computed(() => Math.min(this.page(), this.totalPages()));
  readonly pagedRows = computed(() => {
    const first = (this.displayedPage() - 1) * this.pageSize();
    return this.filteredRows().slice(first, first + this.pageSize());
  });
  readonly rangeFrom = computed(() => this.filteredRows().length === 0 ? 0 : (this.displayedPage() - 1) * this.pageSize() + 1);
  readonly rangeTo = computed(() => Math.min(this.displayedPage() * this.pageSize(), this.filteredRows().length));
  readonly pageNumbers = computed(() => {
    const total = this.totalPages();
    const current = this.displayedPage();
    const start = Math.max(1, Math.min(current - 2, total - 4));
    const end = Math.min(total, start + 4);
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  });

  get entityName(): string {
    switch (this.mode()) {
      case 'process': return 'Process';
      case 'module': return 'Module';
      case 'subprocess': return 'SubProcess';
    }
  }

  get title(): string { return `Add and Update ${this.entityName}`; }
  get isEdit(): boolean { return this.form.controls.vId.value > 0; }

  ngOnInit(): void {
    this.initializeFormEvents();
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(data => {
      const nextMode = data['mode'];
      if (nextMode !== 'process' && nextMode !== 'module' && nextMode !== 'subprocess') return;
      this.mode.set(nextMode);
      this.tableSearch.set('');
      this.page.set(1);
      this.updateModuleValidation();
      this.resetForm();
      this.clearLists();
      this.loadData();
    });
  }

  private initializeFormEvents(): void {
    this.form.controls.processId.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(processId => {
      this.selectedProcessId.set(processId ?? 0);
      this.form.controls.moduleId.setValue(null, { emitEvent: false });
      this.form.controls.moduleId.updateValueAndValidity({ emitEvent: false });
    });
    this.form.controls.isVideo.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(isVideo => this.setVideoValidation(isVideo));
  }

  private updateModuleValidation(): void {
    const control = this.form.controls.moduleId;
    if (this.mode() === 'subprocess') control.setValidators([Validators.required]);
    else control.clearValidators();
    control.updateValueAndValidity({ emitEvent: false });
  }

  private setVideoValidation(isVideo: boolean): void {
    const control = this.form.controls.videoId;
    if (this.mode() === 'subprocess' && isVideo) {
      control.setValidators([Validators.required, Validators.maxLength(200), Validators.pattern(/^[1-9]\d*$/)]);
    } else {
      control.clearValidators();
      control.setValue('', { emitEvent: false });
    }
    control.updateValueAndValidity({ emitEvent: false });
  }

  private clearLists(): void {
    ++this.listRequestVersion;
    ++this.processRequestVersion;
    ++this.moduleRequestVersion;
    this.processes.set([]);
    this.modules.set([]);
    this.subprocesses.set([]);
    this.loading.set(false);
    this.loadingProcesses.set(false);
    this.loadingModules.set(false);
  }

  loadData(): void {
    const currentMode = this.mode();
    this.loadProcesses();
    if (currentMode === 'module') this.loadModules();
    else if (currentMode === 'subprocess') {
      this.loadModules();
      this.loadSubprocesses();
    }
  }

  loadProcesses(): void {
    const version = ++this.processRequestVersion;
    this.loadingProcesses.set(true);
    this.service.getProcesses().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: result => {
        if (version !== this.processRequestVersion) return;
        this.loadingProcesses.set(false);
        if (!result.success) {
          this.processes.set([]);
          this.notify('error', result.message || 'Unable to load processes.');
          return;
        }
        this.processes.set(result.data ?? []);
      },
      error: (error: HttpErrorResponse) => {
        if (version !== this.processRequestVersion) return;
        this.loadingProcesses.set(false);
        this.processes.set([]);
        this.showError(error);
      }
    });
  }

  loadModules(): void {
    const version = ++this.moduleRequestVersion;
    this.loadingModules.set(true);
    this.service.getModules().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: result => {
        if (version !== this.moduleRequestVersion) return;
        this.loadingModules.set(false);
        if (!result.success) {
          this.modules.set([]);
          this.notify('error', result.message || 'Unable to load modules.');
          return;
        }
        this.modules.set(result.data ?? []);
        const selectedModuleId = this.form.controls.moduleId.value;
        if (selectedModuleId !== null && !this.processModules().some(module => module.vId === selectedModuleId)) {
          this.form.controls.moduleId.setValue(null, { emitEvent: false });
          this.form.controls.moduleId.updateValueAndValidity({ emitEvent: false });
        }
      },
      error: (error: HttpErrorResponse) => {
        if (version !== this.moduleRequestVersion) return;
        this.loadingModules.set(false);
        this.modules.set([]);
        this.showError(error);
      }
    });
  }

  loadSubprocesses(): void {
    const version = ++this.listRequestVersion;
    this.loading.set(true);
    this.service.getSubprocesses().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: result => {
        if (version !== this.listRequestVersion) return;
        this.loading.set(false);
        if (!result.success) {
          this.subprocesses.set([]);
          this.notify('error', result.message || 'Unable to load subprocesses.');
          return;
        }
        this.subprocesses.set(result.data ?? []);
      },
      error: (error: HttpErrorResponse) => {
        if (version !== this.listRequestVersion) return;
        this.loading.set(false);
        this.subprocesses.set([]);
        this.showError(error);
      }
    });
  }

  edit(row: TrainingSettingRow): void {
    if (this.saving() || this.deleting()) return;
    const processId = row.processTraining ?? 0;
    const moduleId = this.mode() === 'subprocess' ? this.getModuleId(row) : null;
    const isVideo = this.mode() === 'subprocess' && row.vFlag === 1;
    const videoId = isVideo ? row.videoId ?? '' : '';
    this.form.reset({ vId: row.vId, processId, moduleId, training: row.training, isVideo, videoId }, { emitEvent: false });
    this.selectedProcessId.set(processId);
    this.updateModuleValidation();
    this.setVideoValidation(isVideo);
    this.form.markAsPristine();
    this.form.markAsUntouched();
  }

  clear(): void {
    if (this.saving() || this.deleting()) return;
    this.resetForm();
  }

  private resetForm(): void {
    this.form.reset({ vId: 0, processId: 0, moduleId: null, training: '', isVideo: false, videoId: '' }, { emitEvent: false });
    this.selectedProcessId.set(0);
    this.updateModuleValidation();
    this.setVideoValidation(false);
    this.form.markAsPristine();
    this.form.markAsUntouched();
  }

  save(): void {
    if (this.saving() || this.deleting()) return;
    this.form.markAllAsTouched();
    const value = this.form.getRawValue();
    const training = value.training.trim();
    const currentMode = this.mode();

    if (currentMode !== 'process' && value.processId <= 0) {
      this.form.controls.processId.markAsTouched();
      this.notify('warn', 'Please select a process.');
      return;
    }

    if (currentMode === 'subprocess') {
      const moduleId = value.moduleId;
      if (moduleId === null || moduleId <= 0) {
        this.form.controls.moduleId.markAsTouched();
        this.notify('warn', 'Please select a module.');
        return;
      }
      if (!this.processModules().some(module => module.vId === moduleId)) {
        this.form.controls.moduleId.markAsTouched();
        this.notify('warn', 'Please select a valid module for the selected process.');
        return;
      }
    }

    if (!training || training.length > 200 || this.form.controls.training.invalid) {
      this.form.controls.training.markAsTouched();
      this.notify('warn', `Please enter a valid ${this.entityName} name.`);
      return;
    }

    if (currentMode === 'subprocess' && value.isVideo && (!value.videoId.trim() || this.form.controls.videoId.invalid)) {
      this.form.controls.videoId.markAsTouched();
      this.notify('warn', 'Please enter a valid Video ID.');
      return;
    }

    if (this.form.invalid) {
      this.notify('warn', 'Please complete all required fields.');
      return;
    }

    let request$: Observable<ServiceResultInfo<SoftSkillsSaveResponse>>;
    switch (currentMode) {
      case 'process':
        request$ = this.service.saveProcess({ vId: value.vId, training });
        break;
      case 'module':
        request$ = this.service.saveModule({ vId: value.vId, processId: value.processId, training });
        break;
      case 'subprocess':
        request$ = this.service.saveSubprocess({
          vId: value.vId,
          processId: value.processId,
          moduleId: value.moduleId!,
          training,
          isVideo: value.isVideo,
          videoId: value.isVideo ? value.videoId.trim() : null
        });
        break;
    }

    this.saving.set(true);
    request$.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.saving.set(false))).subscribe({
      next: result => {
        if (!result.success) {
          this.notify('error', result.message || 'Unable to save the record.');
          return;
        }
        this.notify('success', result.message || `${this.entityName} saved successfully.`);
        this.resetForm();
        this.loadData();
      },
      error: (error: HttpErrorResponse) => this.showError(error)
    });
  }

  confirmDelete(row: TrainingSettingRow): void {
    if (this.saving() || this.deleting() || row.vId <= 0) return;
    const selectedMode = this.mode();
    const entityName = this.entityName;
    this.confirmationService.confirm({
      header: `Delete ${entityName}`,
      message: `Are you sure you want to delete "${row.training}"? This will deactivate the ${entityName.toLowerCase()}.`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'connect-dialog-delete',
      rejectButtonStyleClass: 'connect-dialog-cancel',
      accept: () => this.deleteRecord(row.vId, selectedMode, entityName)
    });
  }

  private deleteRecord(vId: number, selectedMode: TrainingSettingMode, entityName: string): void {
    if (this.saving() || this.deleting() || this.mode() !== selectedMode) return;
    let request$: Observable<ServiceResultInfo<unknown>>;
    switch (selectedMode) {
      case 'process': request$ = this.service.deleteProcess(vId); break;
      case 'module': request$ = this.service.deleteModule(vId); break;
      case 'subprocess': request$ = this.service.deleteSubprocess(vId); break;
    }

    this.deleting.set(true);
    this.deletingId.set(vId);
    request$.pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => {
        this.deleting.set(false);
        this.deletingId.set(null);
      })
    ).subscribe({
      next: result => {
        if (!result.success) {
          this.notify('error', result.message || `Unable to delete ${entityName}.`);
          return;
        }
        this.notify('success', result.message || `${entityName} deleted successfully.`);
        if (this.mode() !== selectedMode) return;
        if (this.form.controls.vId.value === vId) this.resetForm();
        this.loadData();
      },
      error: (error: HttpErrorResponse) => this.showError(error)
    });
  }

  getProcessName(processId?: number | null): string {
    if (processId == null || processId <= 0) return '-';
    return this.processes().find(process => process.vId === processId)?.training ?? '-';
  }

  getModuleId(row: TrainingSettingRow): number | null {
    if (row.parentId == null || row.processTraining == null) return null;
    if (row.parentId === row.processTraining) return null;
    return row.parentId;
  }

  getModuleName(row: TrainingSettingRow): string {
    const moduleId = this.getModuleId(row);
    if (moduleId === null) return '-';
    return this.modules().find(module => module.vId === moduleId)?.training ?? `Module ${moduleId}`;
  }

  private notify(severity: 'success' | 'error' | 'warn', detail: string): void {
    this.messages.add({
      severity,
      summary: severity === 'success' ? 'Success' : severity === 'warn' ? 'Validation' : 'Error',
      detail
    });
  }

  private showError(error: HttpErrorResponse): void {
    const message = error.error?.message;
    this.notify('error', typeof message === 'string' && message.trim() ? message : 'Unable to communicate with the API.');
  }
}
