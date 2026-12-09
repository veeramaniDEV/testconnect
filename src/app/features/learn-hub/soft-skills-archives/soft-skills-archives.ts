import { Component, DestroyRef, OnInit, ViewChild, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { Table, TableModule } from 'primeng/table';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { ToastModule } from 'primeng/toast';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ConfirmationService, MessageService } from 'primeng/api';
import { SoftSkillsArchive } from '../../../core/interface/soft-skills-archives.models';
import { SoftSkillsService } from '../../../core/services/soft-skills.service';
import { ExcelExportService } from '../../../core/downloads/excel-export.service';

@Component({
  selector: 'app-soft-skills-archives',
  standalone: true,
 imports: [
  DatePipe,
  TableModule,
  ButtonModule,
  InputTextModule,
  ToastModule,
  ConfirmDialogModule
],
  providers: [ConfirmationService, MessageService],
  templateUrl: './soft-skills-archives.html',
  styleUrl: './soft-skills-archives.scss'
})

export class SoftSkillsArchives implements OnInit {
  private readonly api = inject(SoftSkillsService);
  private readonly messages = inject(MessageService);
  private readonly confirmations = inject(ConfirmationService);
  private readonly destroyRef = inject(DestroyRef);

  readonly archives = signal<SoftSkillsArchive[]>([]);
  readonly isLoading = signal(false);
  readonly isDeleting = signal(false);
  readonly busyFileId = signal<number | null>(null);
  private readonly router = inject(Router);
  private readonly excelExport = inject(ExcelExportService);

@ViewChild('archiveTable') archiveTable?: Table;
  // Change this constant if your application uses a different route.
  private readonly listRoute = '/app/learn-hub/soft-skills/archives';

  ngOnInit(): void {
    this.loadArchives();
  }

  loadArchives(): void {
    this.isLoading.set(true);
    this.api.getArchives().pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.isLoading.set(false))).subscribe({
      next: rows => this.archives.set(rows),
      error: error => this.notifyError('Unable to load archives', error)
    });
  }

  addArchive(): void {
    void this.router.navigate([`${this.listRoute}/add-update`], { queryParams: { mode: 'add' } });
  }

onSearch(value: string): void {
  this.archiveTable?.filterGlobal(value.trim(), 'contains');
}

  deleteArchive(row: SoftSkillsArchive): void {
    if (this.isDeleting()) return;
    this.confirmations.confirm({
      header: 'Delete Confirmation',
      message: `Delete archive "${row.subjectName || row.fileName}"?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        this.isDeleting.set(true);
        this.api.deleteArchive(row.downId).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.isDeleting.set(false))).subscribe({
          next: response => {
            const message = this.api.archiveErrorMessage(response, 'Unable to delete archive.');
            if (message) { this.messages.add({ severity: 'error', summary: 'Delete Failed', detail: message }); return; }
            this.messages.add({ severity: 'success', summary: 'Deleted', detail: 'Archive deleted successfully.' });
            this.loadArchives();
          },
          error: error => this.notifyError('Delete Failed', error)
        });
      }
    });
  }

  viewPdf(row: SoftSkillsArchive): void {
    if (this.busyFileId() !== null) return;
    const tab = window.open('', '_blank'); // Open synchronously to avoid popup blocking.
    if (!tab) { this.messages.add({ severity: 'warn', summary: 'Popup Blocked', detail: 'Allow popups to view this PDF.' }); return; }
    this.busyFileId.set(row.downId);
    this.api.getArchiveFile(row.downId).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.busyFileId.set(null))).subscribe({
      next: blob => {
        if (!blob.size) { tab.close(); this.messages.add({ severity: 'warn', summary: 'No PDF', detail: 'This archive has no PDF file.' }); return; }
        const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
        tab.location.href = url;
        // Keep the object URL alive for browser PDF viewers; revoke when leaving the page.
        this.destroyRef.onDestroy(() => URL.revokeObjectURL(url));
      },
      error: error => { tab.close(); this.notifyError('Unable to view PDF', error); }
    });
  }

  downloadPdf(row: SoftSkillsArchive): void {
    if (this.busyFileId() !== null) return;
    this.busyFileId.set(row.downId);
    this.api.getArchiveFile(row.downId, true).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.busyFileId.set(null))).subscribe({
      next: blob => {
        if (!blob.size) { this.messages.add({ severity: 'warn', summary: 'No PDF', detail: 'This archive has no downloadable PDF.' }); return; }
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = row.fileName?.toLowerCase().endsWith('.pdf') ? row.fileName : `${row.fileName || 'archive'}.pdf`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: error => this.notifyError('Unable to download PDF', error)
    });
  }

  private notifyError(summary: string, error: unknown): void {
    const detail = error instanceof HttpErrorResponse
      ? (typeof error.error?.message === 'string' ? error.error.message : error.message)
      : error instanceof Error ? error.message : 'Please try again.';
    this.messages.add({ severity: 'error', summary, detail, life: 5000 });
  }


async exportExcel(): Promise<void> {
  try {
    const rows = (this.archiveTable?.filteredValue ?? this.archives()) as SoftSkillsArchive[];

    if (!rows.length) {
      this.messages.add({
        severity: 'warn',
        summary: 'No Records',
        detail: 'No archive records available to export.'
      });
      return;
    }

    await this.excelExport.export<SoftSkillsArchive>({
      fileName: 'CONNECT_Soft_Skills_Archives.xlsx',
      sheetName: 'Archives',
      columns: [
        { header: 'Training Name', key: 'meetingName', width: 30, type: 'text' },
        { header: 'Subject Name', key: 'subjectName', width: 25, type: 'text' },
        { header: 'Filename', key: 'fileName', width: 30, type: 'text' },
        { header: 'Created Date', key: 'createdDate', width: 22, type: 'date' },
        { header: 'Created By', key: 'createdBy', width: 25, type: 'text' }
      ],
      data: rows
    });
  } catch (error) {
    console.error('Archives Excel export failed:', error);

    this.messages.add({
      severity: 'error',
      summary: 'Export Failed',
      detail: 'Unable to export archives to Excel.',
      life: 3000
    });
  }
}

}
