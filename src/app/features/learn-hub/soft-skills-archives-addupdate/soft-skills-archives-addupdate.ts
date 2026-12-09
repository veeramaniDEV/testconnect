
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { MessageService } from 'primeng/api';
import { InputTextModule } from 'primeng/inputtext';
import { TextareaModule } from 'primeng/textarea';
import { CheckboxModule } from 'primeng/checkbox';
import { ButtonModule } from 'primeng/button';
import { ToastModule } from 'primeng/toast';
import { SaveSoftSkillsArchiveRequest } from '../../../core/interface/soft-skills-archives.models';
import { SoftSkillsService } from '../../../core/services/soft-skills.service';

@Component({
  selector: 'app-soft-skills-archives-addupdate',
  standalone: true,
  imports: [ReactiveFormsModule, InputTextModule, TextareaModule, CheckboxModule, ButtonModule, ToastModule],
  providers: [MessageService],
  templateUrl: './soft-skills-archives-addupdate.html',
  styleUrl: './soft-skills-archives-addupdate.scss'
})
export class SoftSkillsArchivesAddupdate {
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly api = inject(SoftSkillsService);
  private readonly messages = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  // ==================== Form State ====================
  readonly isSaving = signal(false);
  readonly submitted = signal(false);
  readonly selectedFile = signal<File | null>(null);
  private readonly listRoute = '/app/learn-hub/soft-skills/archives';

  // ==================== Reactive Form ====================
  readonly archiveForm = this.fb.group({
    meetingName: ['', [Validators.required, Validators.maxLength(250)]],
    subjectName: ['', [Validators.required, Validators.maxLength(250)]]
  });

  // ==================== File Selection ====================
  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;

    this.selectedFile.set(null);
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.pdf') || (file.type && file.type !== 'application/pdf')) {
      this.messages.add({
        severity: 'warn',
        summary: 'Invalid File',
        detail: 'Please select a valid PDF file.',
        life: 3000
      });

      input.value = '';
      return;
    }

    this.selectedFile.set(file);
  }

  // ==================== Validation ====================
  getFieldError(name: string): boolean {
    const control = this.archiveForm.get(name);
    return !!control && control.invalid && (control.touched || this.submitted());
  }

  // ==================== Create Archive ====================

  async save(): Promise<void> {
    if (this.isSaving()) return;

    this.submitted.set(true);
    this.archiveForm.markAllAsTouched();

    if (this.archiveForm.invalid) return;

    const file = this.selectedFile();

    if (!file) {
      this.messages.add({
        severity: 'warn',
        summary: 'PDF Required',
        detail: 'Please select a PDF file.',
        life: 3000
      });
      return;
    }

    const values = this.archiveForm.getRawValue();

    const request: SaveSoftSkillsArchiveRequest = {
      downId: 0,
      meetingName: values.meetingName?.trim() ?? '',
      subjectName: values.subjectName?.trim() ?? '',
      orderNo: 0,
      notes: '',
      active: 1,
      file
    };

    this.isSaving.set(true);

    try {
      const response = await firstValueFrom(this.api.saveArchive(request));
      const apiError = this.api.archiveErrorMessage(response, 'Unable to create archive.');

      if (apiError) throw new Error(apiError);
      if (this.destroyRef.destroyed) return;

      this.messages.add({
        severity: 'success',
        summary: 'Success',
        detail: 'Archive created successfully.',
        life: 3000
      });

      this.backToArchives();
    } catch (error) {
      if (!this.destroyRef.destroyed) {
        this.notifyError('Archive Creation Failed', error);
      }
    } finally {
      if (!this.destroyRef.destroyed) {
        this.isSaving.set(false);
      }
    }
  }


  // ==================== Navigation ====================
  backToArchives(): void {
    void this.router.navigate([this.listRoute]);
  }

  // ==================== Error Handling ====================
  private notifyError(summary: string, error: unknown): void {
    const detail = error instanceof HttpErrorResponse
      ? (typeof error.error?.message === 'string' ? error.error.message : error.message)
      : error instanceof Error ? error.message : 'Please try again.';

    this.messages.add({
      severity: 'error',
      summary,
      detail,
      life: 5000
    });
  }
}
