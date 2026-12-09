import { Component, DestroyRef, effect, computed, inject, input, model, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { environment } from '../../../../../environments/environment';
import { ExcelExportService } from '../../../../core/downloads/excel-export.service';
import { TableModule } from 'primeng/table';
import { InputTextModule } from 'primeng/inputtext';
import { ButtonModule } from 'primeng/button';
import { TooltipModule } from 'primeng/tooltip';
import { SelectModule } from 'primeng/select';
import { CheckboxModule } from 'primeng/checkbox';
import { ToastModule } from 'primeng/toast';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import {
  ConfirmationService,
  MessageService
} from 'primeng/api';
import { ApiResponse } from '../../../../core/auth/models/api-response.model';
import { DocumentApiRecord, DocumentRow, SopActivity, SopDocument, SopOption, SopProcess, SopServerRecord, SopSubprocess, SowProcess, SowRecord, SowRow, SowSaveResult } from '../../../../core/interface/client/client-document.models';

type DocumentCategory = 'SOW' | 'MSA' | 'OTHER';

@Component({
  selector: 'app-client-documents',
  standalone: true,
  imports: [
    FormsModule,
    DatePipe,
    TableModule,
    InputTextModule,
    ButtonModule,
    TooltipModule,
    SelectModule,
    CheckboxModule,
    ToastModule,
    ConfirmDialogModule
  ],
  providers: [
    MessageService,
    ConfirmationService
  ],
  templateUrl: './client-documents.html'
})

export class ClientDocuments {
  private readonly messageService = inject(MessageService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly sopHttp = inject(HttpClient);
  private readonly sopDestroyRef = inject(DestroyRef);
  private readonly sopExcelExport = inject(ExcelExportService);
  private get sowEndpoint(): string { return `${environment.apiBaseUrl}/api/clients/${this.clientId()}/sows`; }
  private get msaEndpoint(): string { return `${environment.apiBaseUrl}/api/clients/${this.clientId()}/msas`; }
  private get otherEndpoint(): string { return `${environment.apiBaseUrl}/api/clients/${this.clientId()}/otherdocs`; }
  private get sopEndpoint(): string { return `${environment.apiBaseUrl}/api/clients/${this.clientId()}/sops`; }
  private documentListVersion = 0;
  readonly isLoadingMSAs = signal(false);
  readonly isSavingMSA = signal(false);
  readonly isDeletingMSA = signal(false);
  readonly isLoadingOthers = signal(false);
  readonly isSavingOther = signal(false);
  readonly isDeletingOther = signal(false);
  readonly isLoadingSOPs = signal(false);
  readonly isDeletingSOP = signal(false);
  readonly msaRecords = signal<DocumentRow[]>([]);
  readonly otherRecords = signal<DocumentRow[]>([]);
  private sowListVersion = 0;
  private readonly sopApiUrl = `${environment.apiBaseUrl}/api/Clients`;
  private sopRequestVersion = 0;
  private sopProcessVersion = 0;
  private sopSubprocessVersion = 0;

  // ----------------------- COMPONENT INPUTS AND OUTPUTS -----------------------
  readonly clientId = input<number>(0);
  readonly clientName = input<string>('');
  // Used only if the child handles navigation itself.
  readonly previous = output<void>();
  readonly finish = output<void>();
  // Parent and child use the same signal data.
  // any[] is temporary to support your existing
  // ClientDocument[] store model without another file.
  readonly documents = model<any[]>([]);

  // ----------------------- SOP STATE AND FILTERS -----------------------
  readonly sopClientId = signal<number | null>(null);
  readonly sopProcessId = signal<number | null>(null);
  readonly sopSubprocessId = signal<number | null>(null);
  readonly sopActivityId = signal<number | null>(null);
  readonly sopFiles = signal<File[]>([]);
  readonly sopSearch = signal('');
  readonly isUploadingSOP = signal(false);
  readonly sopProcessOptions = signal<SopOption[]>([]);
  readonly sopSubprocessOptions = signal<SopOption[]>([]);
  readonly sopActivityOptions = signal<SopOption[]>([]);
  readonly sopDocuments = signal<SopDocument[]>([]);
  readonly sopClientOptions = computed<SopOption[]>(() =>
    this.clientId() > 0 ? [{ label: this.clientName(), value: this.clientId() }] : []
  );
  readonly filteredSopDocuments = computed(() => {
    const query = this.sopSearch().trim().toLowerCase();
    if (!query) return this.sopDocuments();
    return this.sopDocuments().filter(doc => [
      doc.clientName, doc.processName, doc.subprocessName,
      doc.activityName, doc.fileName, doc.uploadedBy, doc.uploadedDate
    ].some(value => String(value ?? '').toLowerCase().includes(query)));
  });

  constructor() {
    effect(() => {
      const id = this.clientId();
      untracked(() => {
        if (id !== this.sopClientId()) this.onSopClientChange(id > 0 ? id : null);
        this.reloadSowForClient(id);
        this.reloadDocumentsForClient(id);
      });
    });
  }

  // ----------------------- SOW FORM AND TABLE STATE -----------------------
  readonly processOptions = signal<SopOption[]>([]);
  readonly selectedProcess = signal<number | null>(null);
  readonly editingSowId = signal<number | null>(null);
  readonly isLoadingSows = signal(false);
  readonly isSavingSow = signal(false);
  readonly isDeletingSow = signal(false);
  readonly sowRecords = signal<SowRow[]>([]);
  readonly billFTE = signal(false);
  readonly billHourly = signal(false);
  readonly billFlatFee = signal(false);
  readonly fteValue = signal<number | null>(null);
  readonly hourlyRate = signal<number | null>(null);
  readonly flatFee = signal<number | null>(null);

  // ----------------------- SELECTED DOCUMENT FILES -----------------------
  readonly sowFiles = signal<File[]>([]);
  readonly msaFiles = signal<File[]>([]);
  readonly otherFiles = signal<File[]>([]);

  // ----------------------- SEARCH AND FILTER STATE -----------------------
  readonly sowSearch = signal('');
  readonly msaSearch = signal('');
  readonly otherSearch = signal('');
  // Computed document lists.
  readonly sowDocuments = computed(() => {
    const keyword = this.sowSearch().trim().toLowerCase();
    const rows = this.sowRecords();
    if (!keyword) return rows;
    return rows.filter(item => [
      item.clientName, item.processName, item.fileName, item.fte,
      item.hourlyRate, item.flatFee, item.createdByName, item.createdDate
    ].some(value => String(value ?? '').toLowerCase().includes(keyword)));
  });
  readonly msaDocuments = computed(() => this.filterServerDocuments(this.msaRecords(), this.msaSearch()));
  readonly otherDocuments = computed(() => this.filterServerDocuments(this.otherRecords(), this.otherSearch()));

  // ----------------------- SHARED DOCUMENT HELPERS -----------------------
  private filterServerDocuments(records: DocumentRow[], search: string): DocumentRow[] {
    const term = search.trim().toLowerCase();
    if (!term) return records;
    return records.filter(row => [row.clientName, row.fileName, row.createdBy, row.createdDate]
      .some(value => String(value ?? '').toLowerCase().includes(term)));
  }

  // Select and validate PDFs for MSA, SOW, and Other Documents.
  onFileSelected(event: Event, category: DocumentCategory): void {
    const inputElement = event.target as HTMLInputElement;
    const files = Array.from(inputElement.files ?? []);
    inputElement.value = '';
    if (!files.length) return;

    if (files.some(file => !file.name.toLowerCase().endsWith('.pdf') || (file.type && file.type !== 'application/pdf'))) {
      this.showMessage('warn', 'Invalid File', 'Only PDF documents are allowed.');
      return;
    }
    const maximumFileSize = 20 * 1024 * 1024;
    if (files.some(file => file.size > maximumFileSize)) {
      this.showMessage('warn', 'File Too Large', 'Maximum file size is 20 MB per PDF.');
      return;
    }
    if (category === 'SOW' && this.editingSowId() !== null && files.length > 1) {
      this.showMessage('warn', 'Single PDF Required', 'SOW edit supports one replacement PDF only.');
      return;
    }
    switch (category) {
      case 'SOW': this.sowFiles.set(files); break;
      case 'MSA': this.msaFiles.set(files); break;
      case 'OTHER': this.otherFiles.set(files); break;
    }
  }

  // ----------------------- SOW API OPERATIONS -----------------------
  private reloadSowForClient(clientId: number): void {
    const version = ++this.sowListVersion;
    this.sowRecords.set([]);
    this.processOptions.set([]);
    this.cancelSowEdit();
    if (!Number.isSafeInteger(clientId) || clientId <= 0) return;
    this.loadSowProcesses(clientId, version);
    this.loadSows(clientId, version);
  }

  private loadSowProcesses(clientId: number, version: number): void {
    this.sopHttp.get<ApiResponse<SowProcess[]>>(
      `${environment.apiBaseUrl}/api/Clients/${clientId}/processes`,
      { params: { includeInactive: 'false' } }
    ).pipe(takeUntilDestroyed(this.sopDestroyRef)).subscribe({
      next: response => {
        if (version !== this.sowListVersion) return;
        if (!response.success || !Array.isArray(response.data)) {
          this.showMessage('error', 'Process Load Failed', response.message || 'Unable to load client processes.');
          return;
        }
        this.processOptions.set(response.data.filter(item => item.active === 1).map(item => ({
          label: item.process,
          value: item.compiledId
        })));
      },
      error: (error: HttpErrorResponse) => {
        if (version === this.sowListVersion) this.showMessage('error', 'Process Load Failed', this.httpError(error, 'Unable to load processes.'));
      }
    });
  }

  // SOW: Retrieve list from server
  private loadSows(clientId = this.clientId(), version = this.sowListVersion): void {
    if (clientId <= 0) return;
    this.isLoadingSows.set(true);
    this.sopHttp.get<ApiResponse<SowRecord[]>>(
      `${environment.apiBaseUrl}/api/clients/${clientId}/sows`,
      { params: new HttpParams().set('includeInactive', 'false') }
    ).pipe(
      takeUntilDestroyed(this.sopDestroyRef),
      finalize(() => { if (version === this.sowListVersion) this.isLoadingSows.set(false); })
    ).subscribe({
      next: response => {
        if (version !== this.sowListVersion) return;
        if (response.success && Array.isArray(response.data)) {
          this.sowRecords.set(response.data.map(item => this.mapSowRow(item)));
        } else {
          this.showMessage('error', 'SOW Load Failed', response.message || 'Unable to load SOW records.');
        }
      },
      error: (error: HttpErrorResponse) => {
        if (version === this.sowListVersion) this.showMessage('error', 'SOW Load Failed', this.httpError(error, 'Unable to load SOW records.'));
      }
    });
  }

  private mapSowRow(record: SowRecord): SowRow {
    const processId = record.processId ?? record.processIdCompiled ?? 0;
    const processName = record.processName ?? record.process ??
      this.processOptions().find(item => item.value === processId)?.label ?? '-';
    return {
      id: record.sowId,
      clientId: record.clientId,
      clientName: this.clientName(),
      processId,
      processName,
      fileName: record.fileName ?? record.sowName ?? `SOW_${record.sowId}.pdf`,
      fte: record.fte == null ? null : String(record.fte),
      hourlyRate: record.hrly == null ? null : String(record.hrly),
      flatFee: record.flatFee == null ? null : String(record.flatFee),
      createdByName: record.createdByName ?? null,
      createdDate: record.createdDate ?? ''
    };
  }

  // SOW: Create or update using multipart/form-data
  addSOW(): void {
    if (this.isSavingSow() || this.isDeletingSow() || this.clientId() <= 0) return;
    const processId = this.selectedProcess();
    const isUpdate = this.editingSowId() !== null;
    if (!processId || !this.processOptions().some(item => item.value === processId)) {
      this.showMessage('warn', 'Process Required', 'Please select a client process.');
      return;
    }
    if (!this.billFTE() && !this.billHourly() && !this.billFlatFee()) {
      this.showMessage('warn', 'Bill Type Required', 'Please select at least one bill type.');
      return;
    }
    if (this.billFTE() && !this.isValidAmount(this.fteValue(), true)) {
      this.showMessage('warn', 'Invalid FTE', 'Enter an FTE value greater than zero.');
      return;
    }
    if (this.billHourly() && !this.isValidAmount(this.hourlyRate())) {
      this.showMessage('warn', 'Invalid Hourly Rate', 'Enter a valid hourly rate.');
      return;
    }
    if (this.billFlatFee() && !this.isValidAmount(this.flatFee())) {
      this.showMessage('warn', 'Invalid Flat Fee', 'Enter a valid flat fee.');
      return;
    }
    const files = this.sowFiles();
    if (!isUpdate && !files.length) {
      this.showMessage('warn', 'SOW Required', 'Please select a SOW PDF.');
      return;
    }
    const formData = new FormData();
    formData.append('clientId', String(this.clientId()));
    formData.append('processId', String(processId));
    formData.append('fte', this.billFTE() ? String(this.fteValue()) : '');
    formData.append('hrly', this.billHourly() ? String(this.hourlyRate()) : '');
    formData.append('flatFee', this.billFlatFee() ? String(this.flatFee()) : '');
    if (isUpdate) {
      if (files[0]) formData.append('file', files[0], files[0].name);
    } else {
      files.forEach(file => formData.append('files', file, file.name));
    }
    const sowId = this.editingSowId();
    const endpoint = isUpdate ? `${this.sowEndpoint}/${sowId}` : this.sowEndpoint;
    const request = isUpdate
      ? this.sopHttp.put<ApiResponse<SowSaveResult>>(endpoint, formData)
      : this.sopHttp.post<ApiResponse<SowSaveResult>>(endpoint, formData);
    const clientId = this.clientId();
    const version = this.sowListVersion;
    this.isSavingSow.set(true);
    request.pipe(
      takeUntilDestroyed(this.sopDestroyRef),
      finalize(() => this.isSavingSow.set(false))
    ).subscribe({
      next: response => {
        if (version !== this.sowListVersion || clientId !== this.clientId()) return;
        if (!response?.success) {
          this.showMessage('error', 'Save Failed', response?.message || 'Unable to save SOW.');
          return;
        }
        this.showMessage('success', isUpdate ? 'SOW Updated' : 'SOW Added', response.message || 'SOW saved successfully.');
        this.cancelSowEdit();
        this.loadSows(clientId, version);
      },
      error: (error: HttpErrorResponse) => this.showMessage('error', 'Save Failed', this.httpError(error, 'Unable to save SOW.'))
    });
  }

  // SOW: Get by ID before edit
  editSOW(row: SowRow): void {
    if (this.isSavingSow() || this.isLoadingSows() || this.isDeletingSow()) return;
    const version = this.sowListVersion;
    this.sopHttp.get<ApiResponse<SowRecord>>(`${this.sowEndpoint}/${row.id}`)
      .pipe(takeUntilDestroyed(this.sopDestroyRef)).subscribe({
        next: response => {
          if (version !== this.sowListVersion) return;
          if (!response.success || !response.data || response.data.clientId !== this.clientId()) {
            this.showMessage('error', 'Load Failed', response.message || 'Unable to load SOW details.');
            return;
          }
          const item = response.data;
          const processId = item.processId ?? item.processIdCompiled ?? row.processId;
          const fte = item.fte == null || item.fte === '' ? null : Number(item.fte);
          const hrly = item.hrly == null || item.hrly === '' ? null : Number(item.hrly);
          const flatFee = item.flatFee == null || item.flatFee === '' ? null : Number(item.flatFee);
          this.editingSowId.set(row.id);
          this.selectedProcess.set(processId);
          this.billFTE.set(fte !== null);
          this.billHourly.set(hrly !== null);
          this.billFlatFee.set(flatFee !== null);
          this.fteValue.set(fte);
          this.hourlyRate.set(hrly);
          this.flatFee.set(flatFee);
          this.sowFiles.set([]);
        },
        error: (error: HttpErrorResponse) => this.showMessage('error', 'Load Failed', this.httpError(error, 'Unable to load SOW details.'))
      });
  }

  cancelSowEdit(): void {
    this.editingSowId.set(null);
    this.resetSOWForm();
  }

  // SOW - View PDF in New Tab
  viewSOW(row: SowRow): void {
    if (!Number.isSafeInteger(row.id) || row.id <= 0) return;
    const pdfWindow = window.open('', '_blank');
    this.sopHttp.get(`${this.sowEndpoint}/${row.id}/file`, {
      responseType: 'blob'
    }).pipe(
      takeUntilDestroyed(this.sopDestroyRef)
    ).subscribe({
      next: (blob: Blob) => {
        if (!blob.size) {
          pdfWindow?.close();
          this.showMessage('warn', 'PDF Unavailable', 'SOW PDF is empty.');
          return;
        }
        const pdfUrl = URL.createObjectURL(blob);
        if (pdfWindow && !pdfWindow.closed) {
          pdfWindow.location.href = pdfUrl;
        } else {
          this.showMessage('warn', 'Popup Blocked', 'Please allow pop-ups to view the PDF.');
          URL.revokeObjectURL(pdfUrl);
          return;
        }
        setTimeout(() => URL.revokeObjectURL(pdfUrl), 60000);
      },
      error: (error: HttpErrorResponse) => {
        pdfWindow?.close();
        this.showMessage(
          'error',
          'View Failed',
          error.status === 404
            ? 'SOW PDF was not found.'
            : 'Unable to load SOW PDF.'
        );
      }
    });
  }

  deleteSOW(row: SowRow): void {
    if (this.isDeletingSow() || this.isSavingSow()) return;
    this.confirmationService.confirm({
      header: 'Delete SOW',
      message: `Are you sure you want to delete "${row.fileName}"?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'connect-dialog-delete',
      rejectButtonStyleClass: 'connect-dialog-cancel',
      accept: () => {
        const clientId = this.clientId();
        const version = this.sowListVersion;
        this.isDeletingSow.set(true);
        this.sopHttp.delete<ApiResponse<unknown>>(`${this.sowEndpoint}/${row.id}`).pipe(
          takeUntilDestroyed(this.sopDestroyRef),
          finalize(() => this.isDeletingSow.set(false))
        ).subscribe({
          next: response => {
            if (version !== this.sowListVersion) return;
            if (!response?.success) {
              this.showMessage('error', 'Delete Failed', response?.message || 'Unable to delete SOW.');
              return;
            }
            if (this.editingSowId() === row.id) this.cancelSowEdit();
            this.showMessage('success', 'SOW Deleted', response.message || 'SOW deleted successfully.');
            this.loadSows(clientId, version);
          },
          error: (error: HttpErrorResponse) => this.showMessage('error', 'Delete Failed', this.httpError(error, 'Unable to delete SOW.'))
        });
      }
    });
  }

  async exportSOWExcel(): Promise<void> {
    const rows = this.sowDocuments();
    if (!rows.length) {
      this.showMessage('warn', 'No Data', 'No SOW records available to export.');
      return;
    }
    try {
      await this.sopExcelExport.export({
        fileName: `CONNECT_Client_SOW_${this.clientId()}.xlsx`,
        sheetName: 'SOW',
        columns: [
          { header: 'Client', key: 'clientName', width: 30 },
          { header: 'Process', key: 'processName', width: 30 },
          { header: 'FTE', key: 'fte', width: 15 },
          { header: 'Hourly Rate', key: 'hourlyRate', width: 20 },
          { header: 'Flat Fee', key: 'flatFee', width: 20 },
          { header: 'SOW', key: 'fileName', width: 40 },
          { header: 'Created By', key: 'createdByName', width: 25 },
          { header: 'Created Date', key: 'createdDate', width: 25 }
        ],
        data: rows
      });
    } catch (error) {
      console.error('SOW Excel export failed:', error);
      this.showMessage('error', 'Export Failed', 'Unable to export SOW list.');
    }
  }

  private httpError(error: HttpErrorResponse, fallback: string): string {
    return typeof error.error?.message === 'string' ? error.error.message : fallback;
  }

  // ----------------------- MSA AND OTHER DOCUMENT APIs -----------------------
  private reloadDocumentsForClient(clientId: number): void {
    const version = ++this.documentListVersion;
    this.msaRecords.set([]);
    this.otherRecords.set([]);
    this.sopDocuments.set([]);
    this.msaFiles.set([]);
    this.otherFiles.set([]);
    this.sopFiles.set([]);
    if (!Number.isSafeInteger(clientId) || clientId <= 0) return;
    this.loadMSAs(clientId, version);
    this.loadOtherDocuments(clientId, version);
    this.loadSOPs(clientId, version);
  }

  private mapDocumentRow(record: DocumentApiRecord, category: 'MSA' | 'OTHER'): DocumentRow {
    return {
      id: category === 'MSA' ? (record.msaId ?? 0) : (record.odsId ?? record.otherDocId ?? 0),
      clientName: record.clientName ?? this.clientName(),
      fileName: category === 'MSA'
        ? (record.msaName ?? record.fileName ?? record.originalFileName ?? '-')
        : (record.otherDocsName ?? record.odsName ?? record.otherDocName ?? record.fileName ?? record.originalFileName ?? '-'),
      createdBy: record.createdByName ?? record.userName ?? record.createdBy ?? '-',
      createdDate: record.createdDate ?? ''
    };
  }

  private loadMSAs(clientId = this.clientId(), version = this.documentListVersion): void {
    if (clientId <= 0) return;
    this.isLoadingMSAs.set(true);
    this.sopHttp.get<ApiResponse<DocumentApiRecord[]>>(`${this.sopApiUrl}/${clientId}/msas`, {
      params: { includeInactive: 'false' }
    }).pipe(
      takeUntilDestroyed(this.sopDestroyRef),
      finalize(() => { if (version === this.documentListVersion) this.isLoadingMSAs.set(false); })
    ).subscribe({
      next: response => {
        if (version !== this.documentListVersion || clientId !== this.clientId()) return;
        if (response.success && Array.isArray(response.data)) {
          this.msaRecords.set(response.data.map(item => this.mapDocumentRow(item, 'MSA')));
        } else {
          this.showMessage('error', 'MSA Load Failed', response.message || 'Unable to load MSA documents.');
        }
      },
      error: (error: HttpErrorResponse) => {
        if (version === this.documentListVersion) this.showMessage('error', 'MSA Load Failed', this.httpError(error, 'Unable to load MSA documents.'));
      }
    });
  }

  addMSA(): void {
    const files = this.msaFiles();
    const clientId = this.clientId();
    if (this.isSavingMSA() || clientId <= 0) return;
    if (!files.length) {
      this.showMessage('warn', 'MSA Required', 'Please select an MSA PDF.');
      return;
    }
    const payload = new FormData();
    payload.append('clientId', String(clientId));
    files.forEach(file => payload.append('files', file, file.name));
    const version = this.documentListVersion;
    this.isSavingMSA.set(true);
    this.sopHttp.post<ApiResponse<unknown>>(this.msaEndpoint, payload).pipe(
      takeUntilDestroyed(this.sopDestroyRef),
      finalize(() => this.isSavingMSA.set(false))
    ).subscribe({
      next: response => {
        if (clientId !== this.clientId() || version !== this.documentListVersion) return;
        if (!response?.success) {
          this.showMessage('error', 'MSA Upload Failed', response?.message || 'Unable to upload MSA.');
          return;
        }
        this.msaFiles.set([]);
        this.clearFileInput('msaFile');
        this.showMessage('success', 'MSA Added', response.message || 'MSA uploaded successfully.');
        this.loadMSAs(clientId, version);
      },
      error: (error: HttpErrorResponse) => this.showMessage('error', 'MSA Upload Failed', this.httpError(error, 'Unable to upload MSA.'))
    });
  }

  viewMSA(row: DocumentRow): void {
    this.viewServerPdf(`${this.msaEndpoint}/${row.id}/file`, row.id, 'MSA');
  }

  deleteMSA(row: DocumentRow): void {
    if (this.isDeletingMSA() || this.isSavingMSA() || row.id <= 0) return;
    this.confirmationService.confirm({
      header: 'Delete MSA',
      message: `Are you sure you want to delete "${row.fileName}"?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'connect-dialog-delete',
      rejectButtonStyleClass: 'connect-dialog-cancel',
      accept: () => {
        const clientId = this.clientId();
        const version = this.documentListVersion;
        this.isDeletingMSA.set(true);
        this.sopHttp.delete<ApiResponse<unknown>>(`${this.msaEndpoint}/${row.id}`).pipe(
          takeUntilDestroyed(this.sopDestroyRef),
          finalize(() => this.isDeletingMSA.set(false))
        ).subscribe({
          next: response => {
            if (version !== this.documentListVersion || clientId !== this.clientId()) return;
            if (!response?.success) {
              this.showMessage('error', 'Delete Failed', response?.message || 'Unable to delete MSA.');
              return;
            }
            this.showMessage('success', 'MSA Deleted', response.message || 'MSA deleted successfully.');
            this.loadMSAs(clientId, version);
          },
          error: (error: HttpErrorResponse) => this.showMessage('error', 'Delete Failed', this.httpError(error, 'Unable to delete MSA.'))
        });
      }
    });
  }

  // ----------------------- OTHER DOCUMENT OPERATIONS -----------------------
  private loadOtherDocuments(clientId = this.clientId(), version = this.documentListVersion): void {
    if (clientId <= 0) return;
    this.isLoadingOthers.set(true);
    this.sopHttp.get<ApiResponse<DocumentApiRecord[]>>(`${this.sopApiUrl}/${clientId}/otherdocs`, {
      params: { includeInactive: 'false' }
    }).pipe(
      takeUntilDestroyed(this.sopDestroyRef),
      finalize(() => { if (version === this.documentListVersion) this.isLoadingOthers.set(false); })
    ).subscribe({
      next: response => {
        if (version !== this.documentListVersion || clientId !== this.clientId()) return;
        if (response.success && Array.isArray(response.data)) {
          this.otherRecords.set(response.data.map(item => this.mapDocumentRow(item, 'OTHER')));
        } else {
          this.showMessage('error', 'Other Documents Load Failed', response.message || 'Unable to load documents.');
        }
      },
      error: (error: HttpErrorResponse) => {
        if (version === this.documentListVersion) this.showMessage('error', 'Other Documents Load Failed', this.httpError(error, 'Unable to load documents.'));
      }
    });
  }

  addOtherDocument(): void {
    const files = this.otherFiles();
    const clientId = this.clientId();
    if (this.isSavingOther() || clientId <= 0) return;
    if (!files.length) {
      this.showMessage('warn', 'Document Required', 'Please select a PDF document.');
      return;
    }
    const payload = new FormData();
    payload.append('clientId', String(clientId));
    files.forEach(file => payload.append('files', file, file.name));
    const version = this.documentListVersion;
    this.isSavingOther.set(true);
    this.sopHttp.post<ApiResponse<unknown>>(this.otherEndpoint, payload).pipe(
      takeUntilDestroyed(this.sopDestroyRef),
      finalize(() => this.isSavingOther.set(false))
    ).subscribe({
      next: response => {
        if (version !== this.documentListVersion || clientId !== this.clientId()) return;
        if (!response?.success) {
          this.showMessage('error', 'Upload Failed', response?.message || 'Unable to upload document.');
          return;
        }
        this.otherFiles.set([]);
        this.clearFileInput('otherFile');
        this.showMessage('success', 'Document Added', response.message || 'Document uploaded successfully.');
        this.loadOtherDocuments(clientId, version);
      },
      error: (error: HttpErrorResponse) => this.showMessage('error', 'Upload Failed', this.httpError(error, 'Unable to upload document.'))
    });
  }

  viewOtherDocument(row: DocumentRow): void {
    this.viewServerPdf(`${this.otherEndpoint}/${row.id}/file`, row.id, 'Document');
  }

  deleteOtherDocument(row: DocumentRow): void {
    if (this.isDeletingOther() || this.isSavingOther() || row.id <= 0) return;
    this.confirmationService.confirm({
      header: 'Delete Document',
      message: `Are you sure you want to delete "${row.fileName}"?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'connect-dialog-delete',
      rejectButtonStyleClass: 'connect-dialog-cancel',
      accept: () => {
        const clientId = this.clientId();
        const version = this.documentListVersion;
        this.isDeletingOther.set(true);
        this.sopHttp.delete<ApiResponse<unknown>>(`${this.otherEndpoint}/${row.id}`).pipe(
          takeUntilDestroyed(this.sopDestroyRef),
          finalize(() => this.isDeletingOther.set(false))
        ).subscribe({
          next: response => {
            if (version !== this.documentListVersion || clientId !== this.clientId()) return;
            if (!response?.success) {
              this.showMessage('error', 'Delete Failed', response?.message || 'Unable to delete document.');
              return;
            }
            this.showMessage('success', 'Document Deleted', response.message || 'Document deleted successfully.');
            this.loadOtherDocuments(clientId, version);
          },
          error: (error: HttpErrorResponse) => this.showMessage('error', 'Delete Failed', this.httpError(error, 'Unable to delete document.'))
        });
      }
    });
  }

  // ----------------------- SHARED PDF AND FILE HELPERS -----------------------
  private viewServerPdf(url: string, id: number, category: string): void {
    if (!Number.isSafeInteger(id) || id <= 0) return;
    const tab = window.open('', '_blank');
    this.sopHttp.get(url, { responseType: 'blob' }).pipe(
      takeUntilDestroyed(this.sopDestroyRef)
    ).subscribe({
      next: (blob: Blob) => {
        if (!blob.size || !tab || tab.closed) {
          tab?.close();
          this.showMessage('warn', 'View Unavailable', !blob.size ? 'PDF is empty.' : 'Please allow pop-ups to view the PDF.');
          return;
        }
        const fileUrl = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
        tab.location.href = fileUrl;
        setTimeout(() => URL.revokeObjectURL(fileUrl), 60000);
      },
      error: (error: HttpErrorResponse) => {
        tab?.close();
        this.showMessage('error', `${category} View Failed`, this.httpError(error, 'Unable to load PDF.'));
      }
    });
  }

  private clearFileInput(id: string): void {
    const inputElement = document.getElementById(id) as HTMLInputElement | null;
    if (inputElement) inputElement.value = '';
  }

  // Validate billing amounts.
  private isValidAmount(
    value: number | null,
    greaterThanZero = false
  ): boolean {
    if (value === null || value === undefined) {
      return false;
    }
    const amount = Number(value);
    if (!Number.isFinite(amount)) {
      return false;
    }
    return greaterThanZero
      ? amount > 0
      : amount >= 0;
  }

  // Reset SOW form.
  private resetSOWForm(): void {
    this.selectedProcess.set(null);
    this.billFTE.set(false);
    this.billHourly.set(false);
    this.billFlatFee.set(false);
    this.fteValue.set(null);
    this.hourlyRate.set(null);
    this.flatFee.set(null);
    this.sowFiles.set([]);
  }

  // ----------------------- MSA AND OTHER DOCUMENT EXCEL EXPORT -----------------------
  async exportExcel(category: DocumentCategory): Promise<void> {
    const records = category === 'MSA' ? this.msaDocuments() : category === 'OTHER' ? this.otherDocuments() : [];
    if (!records.length) {
      this.showMessage('warn', 'No Records', 'No documents available to export.');
      return;
    }
    try {
      await this.sopExcelExport.export({
        fileName: `CONNECT_Client_${category}_Documents_${this.clientId()}.xlsx`,
        sheetName: category === 'MSA' ? 'MSA' : 'Other Documents',
        columns: [
          { header: 'Client', key: 'clientName', width: 30 },
          { header: category === 'MSA' ? 'MSA' : 'Other Docs', key: 'fileName', width: 45 },
          { header: 'Created By', key: 'createdBy', width: 25 },
          { header: 'Created Date', key: 'createdDate', width: 25 }
        ],
        data: records
      });
    } catch (error) {
      console.error(`${category} Excel export failed:`, error);
      this.showMessage('error', 'Export Failed', 'Unable to export document list.');
    }
  }

  // ----------------------- SOP CASCADING DROPDOWNS -----------------------
  onSopClientChange(clientId: number | null): void {
    const version = ++this.sopRequestVersion;
    ++this.sopProcessVersion;
    ++this.sopSubprocessVersion;
    this.sopClientId.set(clientId);
    this.sopProcessId.set(null);
    this.sopSubprocessId.set(null);
    this.sopActivityId.set(null);
    this.sopProcessOptions.set([]);
    this.sopSubprocessOptions.set([]);
    this.sopActivityOptions.set([]);
    if (!clientId || clientId !== this.clientId()) return;
    this.sopHttp.get<ApiResponse<SopProcess[]>>(`${this.sopApiUrl}/${clientId}/processes`, {
      params: { includeInactive: 'false' }
    }).pipe(takeUntilDestroyed(this.sopDestroyRef)).subscribe({
      next: response => {
        if (version !== this.sopRequestVersion) return;
        if (!response.success || !Array.isArray(response.data)) {
          this.sopError(response.message || 'Unable to load processes.');
          return;
        }
        this.sopProcessOptions.set(response.data.filter(item => item.active === 1).map(item => ({
          label: item.process,
          value: item.compiledId
        })));
      },
      error: (error: HttpErrorResponse) => {
        if (version === this.sopRequestVersion) this.sopError(error.error?.message || 'Unable to load processes.');
      }
    });
  }

  onSopProcessChange(processId: number | null): void {
    const version = ++this.sopProcessVersion;
    ++this.sopSubprocessVersion;
    this.sopProcessId.set(processId);
    this.sopSubprocessId.set(null);
    this.sopActivityId.set(null);
    this.sopSubprocessOptions.set([]);
    this.sopActivityOptions.set([]);
    const clientId = this.sopClientId();
    if (!clientId || !processId) return;
    this.sopHttp.get<ApiResponse<SopSubprocess[]>>(`${this.sopApiUrl}/${clientId}/subprocesses`, {
      params: { parentId: String(processId), includeInactive: 'false' }
    }).pipe(takeUntilDestroyed(this.sopDestroyRef)).subscribe({
      next: response => {
        if (version !== this.sopProcessVersion || this.sopClientId() !== clientId) return;
        if (!response.success || !Array.isArray(response.data)) {
          this.sopError(response.message || 'Unable to load subprocesses.');
          return;
        }
        this.sopSubprocessOptions.set(response.data.filter(item => item.active === 1).map(item => ({
          label: item.subProcess,
          value: item.compiledId
        })));
      },
      error: (error: HttpErrorResponse) => {
        if (version === this.sopProcessVersion) this.sopError(error.error?.message || 'Unable to load subprocesses.');
      }
    });
  }

  onSopSubprocessChange(subprocessId: number | null): void {
    const version = ++this.sopSubprocessVersion;
    this.sopSubprocessId.set(subprocessId);
    this.sopActivityId.set(null);
    this.sopActivityOptions.set([]);
    const clientId = this.sopClientId();
    const processId = this.sopProcessId();
    if (!clientId || !processId || !subprocessId) return;
    this.sopHttp.get<ApiResponse<SopActivity[]>>(`${this.sopApiUrl}/${clientId}/activities`, {
      params: {
        processId: String(processId),
        subProcessId: String(subprocessId),
        includeInactive: 'false'
      }
    }).pipe(takeUntilDestroyed(this.sopDestroyRef)).subscribe({
      next: response => {
        if (version !== this.sopSubprocessVersion || this.sopProcessId() !== processId || this.sopClientId() !== clientId) return;
        if (!response.success || !Array.isArray(response.data)) {
          this.sopError(response.message || 'Unable to load activities.');
          return;
        }
        this.sopActivityOptions.set(response.data.filter(item => item.active === 1).map(item => ({
          label: item.activityName,
          value: item.aid
        })));
      },
      error: (error: HttpErrorResponse) => {
        if (version === this.sopSubprocessVersion) this.sopError(error.error?.message || 'Unable to load activities.');
      }
    });
  }

  // ----------------------- SOP API OPERATIONS -----------------------
  private loadSOPs(clientId = this.clientId(), version = this.documentListVersion): void {
    if (clientId <= 0) return;
    this.isLoadingSOPs.set(true);
    this.sopHttp.get<ApiResponse<SopServerRecord[]>>(`${this.sopApiUrl}/${clientId}/sops`, {
      params: { includeInactive: 'false' }
    }).pipe(
      takeUntilDestroyed(this.sopDestroyRef),
      finalize(() => { if (version === this.documentListVersion) this.isLoadingSOPs.set(false); })
    ).subscribe({
      next: response => {
        if (version !== this.documentListVersion || clientId !== this.clientId()) return;
        if (!response.success || !Array.isArray(response.data)) {
          this.sopError(response.message || 'Unable to load SOPs.');
          return;
        }
        this.sopDocuments.set(response.data.map(row => ({
          id: row.sopId ?? row.id ?? 0,
          clientName: row.clientName ?? this.clientName(),
          processName: row.processName ?? '-',
          subprocessName: row.subProcessName ?? '-',
          activityName: row.activityName ?? '-',
          fileName: row.sopName ?? row.fileName ?? '-',
          uploadedBy: row.uploadedBy ?? row.createdByName ?? row.userName ?? null,
          uploadedDate: row.uploadedDate ?? row.createdDate ?? ''
        })));
      },
      error: (error: HttpErrorResponse) => {
        if (version === this.documentListVersion) this.sopError(this.httpError(error, 'Unable to load SOPs.'));
      }
    });
  }

  onSopFileSelected(event: Event): void {
    const inputElement = event.target as HTMLInputElement;
    const files = Array.from(inputElement.files ?? []);
    inputElement.value = '';
    if (!files.length) return;

    if (files.some(file => !file.name.toLowerCase().endsWith('.pdf') || (file.type && file.type !== 'application/pdf'))) {
      this.sopError('Only PDF files are allowed.');
      return;
    }
    const maximumRequestSize = 100 * 1024 * 1024;
    if (files.reduce((sum, file) => sum + file.size, 0) > maximumRequestSize) {
      this.sopError('Maximum total SOP upload size is 100 MB.');
      return;
    }
    this.sopFiles.set(files);
  }

  // SOP - Upload PDF
  addSOP(): void {
    if (this.isUploadingSOP()) return;

    const clientId = this.sopClientId();
    const processId = this.sopProcessId();
    const subProcessId = this.sopSubprocessId();
    const activityId = this.sopActivityId();
    const files = this.sopFiles();

    // Validate required fields
    if (!clientId || clientId !== this.clientId()) {
      this.showMessage('warn', 'Client Required', 'Please select a client.');
      return;
    }

    if (!processId) {
      this.showMessage('warn', 'Process Required', 'Please select a process.');
      return;
    }

    if (!subProcessId) {
      this.showMessage('warn', 'Subprocess Required', 'Please select a subprocess.');
      return;
    }

    if (!activityId) {
      this.showMessage('warn', 'Activity Required', 'Please select an activity.');
      return;
    }

    if (!files.length) {
      this.showMessage('warn', 'SOP Required', 'Please select a SOP PDF.');
      return;
    }

    // Resolve selected dropdown names
    const processName = this.sopProcessOptions()
      .find(item => item.value === processId)?.label ?? '';

    const subProcessName = this.sopSubprocessOptions()
      .find(item => item.value === subProcessId)?.label ?? '';

    const activityName = this.sopActivityOptions()
      .find(item => item.value === activityId)?.label ?? '';

    // Prepare multipart/form-data payload
    const payload = new FormData();
    files.forEach(file => payload.append('Files', file, file.name));
    payload.append('ClientId', String(clientId));
    payload.append('ProcessId', String(processId));
    payload.append('SubProcessId', String(subProcessId));
    payload.append('ActivityId', String(activityId));
    payload.append('ProcessName', processName);
    payload.append('SubProcessName', subProcessName);
    payload.append('ActivityName', activityName);
    payload.append('Active', '1');

    const version = this.documentListVersion;
    this.isUploadingSOP.set(true);

    // Call Add SOP API
    this.sopHttp.post<ApiResponse<unknown>>(this.sopEndpoint, payload).pipe(
      takeUntilDestroyed(this.sopDestroyRef),
      finalize(() => this.isUploadingSOP.set(false))
    ).subscribe({
      next: response => {
        if (version !== this.documentListVersion || clientId !== this.clientId()) return;

        if (!response?.success) {
          this.sopError(response?.message || 'Unable to upload SOP.');
          return;
        }

        this.onSopProcessChange(null);
        this.sopFiles.set([]);
        this.clearFileInput('sopFile');

        this.showMessage(
          'success',
          'SOP Added',
          response.message || 'SOP uploaded successfully.'
        );

        this.loadSOPs(clientId, version);
      },
      error: (error: HttpErrorResponse) => {
        this.sopError(this.httpError(error, 'Unable to upload SOP.'));
      }
    });
  }

  viewSOP(doc: SopDocument): void {
    this.viewServerPdf(`${this.sopEndpoint}/${doc.id}/file`, doc.id, 'SOP');
  }

  deleteSOP(doc: SopDocument): void {
    if (this.isDeletingSOP() || this.isUploadingSOP() || doc.id <= 0) return;
    this.confirmationService.confirm({
      header: 'Delete SOP',
      message: `Are you sure you want to delete "${doc.fileName}"?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'connect-dialog-delete',
      rejectButtonStyleClass: 'connect-dialog-cancel',
      accept: () => {
        const clientId = this.clientId();
        const version = this.documentListVersion;
        this.isDeletingSOP.set(true);
        this.sopHttp.delete<ApiResponse<unknown>>(`${this.sopEndpoint}/${doc.id}`).pipe(
          takeUntilDestroyed(this.sopDestroyRef),
          finalize(() => this.isDeletingSOP.set(false))
        ).subscribe({
          next: response => {
            if (version !== this.documentListVersion || clientId !== this.clientId()) return;
            if (!response?.success) {
              this.sopError(response?.message || 'Unable to delete SOP.');
              return;
            }
            this.showMessage('success', 'SOP Deleted', response.message || 'SOP deleted successfully.');
            this.loadSOPs(clientId, version);
          },
          error: (error: HttpErrorResponse) => this.sopError(this.httpError(error, 'Unable to delete SOP.'))
        });
      }
    });
  }

  async exportSOPExcel(): Promise<void> {
    const docs = this.filteredSopDocuments();
    if (!docs.length) {
      this.showMessage('warn', 'No Records', 'No SOP documents available to export.');
      return;
    }
    try {
      await this.sopExcelExport.export({
        fileName: `CONNECT_Client_SOP_${this.clientId()}.xlsx`,
        sheetName: 'SOP',
        columns: [
          { header: 'Client', key: 'clientName', width: 30 },
          { header: 'Process', key: 'processName', width: 30 },
          { header: 'Subprocess', key: 'subprocessName', width: 30 },
          { header: 'Activity', key: 'activityName', width: 35 },
          { header: 'SOP Name', key: 'fileName', width: 45 },
          { header: 'Uploaded By', key: 'uploadedBy', width: 25 },
          { header: 'Uploaded Date', key: 'uploadedDate', width: 25 }
        ],
        data: docs
      });
    } catch (error) {
      console.error('SOP Excel export failed:', error);
      this.sopError('Unable to export SOP list.');
    }
  }

  private sopError(detail: string): void {
    this.showMessage('error', 'SOP', detail);
  }

  // ----------------------- STEPPER NAVIGATION -----------------------
  goPrevious(): void {
    this.previous.emit();
  }

  completeStep(): void {
    this.finish.emit();
  }

  // ----------------------- NOTIFICATIONS -----------------------
  private showMessage(
    severity: 'success' | 'warn' | 'error',
    summary: string,
    detail: string
  ): void {
    this.messageService.add({
      severity,
      summary,
      detail,
      life: 1000
    });
  }
}
