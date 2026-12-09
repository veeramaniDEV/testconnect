import { Component, DestroyRef, Input, OnChanges, SimpleChanges, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { InputTextModule } from 'primeng/inputtext';
import { InputMaskModule } from 'primeng/inputmask';
import { TableModule } from 'primeng/table';
import { ToastModule } from 'primeng/toast';
import { ConfirmationService, MessageService } from 'primeng/api';
import { environment } from '../../../../../environments/environment';
import { showMessage } from '../../../../shared/utils/notification.utils';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import * as ExcelJS from 'exceljs';
import { ExcelExportService } from '../../../../core/downloads/excel-export.service';
import { ApiResponse } from '../../../../core/auth/models/api-response.model';
import { ButtonModule } from 'primeng/button';
import { ClientContact } from '../../../../core/interface/client/client.models';
import { SelectModule } from 'primeng/select';

@Component({
  selector: 'app-client-contacts',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    InputTextModule,
    InputMaskModule,
    SelectModule,
    TableModule,
    ToastModule,
    ConfirmDialogModule,
    ButtonModule
  ],
  providers: [MessageService, ConfirmationService],
  templateUrl: './client-contacts.html'
})

export class ClientContacts implements OnChanges {
  // Dependencies
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly messages = inject(MessageService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly excelExport = inject(ExcelExportService);

  // Component Inputs
  @Input() clientId = 0;
  @Input() readOnly = false;

  // API Configuration
  private readonly baseUrl = environment.apiBaseUrl;
  private readonly contactsEndpoint = `${this.baseUrl}/api/Clients`;
  private requestVersion = 0;

  // State Signals
  readonly contacts = signal<ClientContact[]>([]);
  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly isDeleting = signal(false);
  readonly editingId = signal<number | null>(null);
  readonly search = signal('');

  readonly countryCodes = [
    { label: 'US (+1)', value: '+1' },
    { label: 'IND (+91)', value: '+91' }
  ];

  // Filtered Contacts
  readonly filteredContacts = computed(() => {
    const keyword = this.search().trim().toLowerCase();
    if (!keyword) return this.contacts();
    return this.contacts().filter(contact =>
      [
        contact.contactName,
        contact.designation,
        contact.contactNumber,
        contact.emailId
      ].some(value =>
        String(value ?? '').toLowerCase().includes(keyword)
      )
    );
  });

  onSearchChange(value: string): void {
    this.search.set(value);
  }

  // Contact Form
  readonly contactForm = this.fb.nonNullable.group({
    contactName: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(500)]],
    designation: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(400)]],
    code: ['+1'],
    contactNumber: ['', [Validators.required, Validators.pattern(/^\d{10}$/)]],
    extension: ['', Validators.pattern(/^\d*$/)],
    emailId: ['', [Validators.required, Validators.email, Validators.maxLength(150)]]
  });

  // Lifecycle
  ngOnChanges(changes: SimpleChanges): void {
    if (changes['readOnly']) {
      this.applyReadOnly();
    }
    if (changes['clientId']) {
      this.requestVersion++;
      this.cancelEdit();
      this.contacts.set([]);
      if (this.clientId > 0) {
        this.loadContacts();
      }
    }
  }

  // Form Helpers
  private applyReadOnly(): void {
    if (this.readOnly) {
      this.contactForm.disable({ emitEvent: false });
    } else {
      this.contactForm.enable({ emitEvent: false });
    }
  }

  getFieldError(field: string): boolean {
    const control = this.contactForm.get(field);
    return !!control && control.invalid && (control.touched || control.dirty);
  }

  // Load Contacts
  loadContacts(): void {
    if (this.clientId <= 0) return;
    const clientId = this.clientId;
    const version = this.requestVersion;
    this.isLoading.set(true);
    this.http.get<ApiResponse<ClientContact[]>>(
      `${this.contactsEndpoint}/${clientId}/contacts`
    )
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (version === this.requestVersion) {
            this.isLoading.set(false);
          }
        })
      )
      .subscribe({
        next: response => {
          if (version !== this.requestVersion) return;
          if (!response.success || !Array.isArray(response.data)) {
            this.contacts.set([]);
            showMessage(
              this.messages,
              'error',
              'Load Failed',
              response.message || 'Unable to load contacts.'
            );
            return;
          }
          this.contacts.set(response.data);
        },
        error: (error: HttpErrorResponse) => {
          if (version !== this.requestVersion) return;
          this.contacts.set([]);
          showMessage(
            this.messages,
            'error',
            'Load Failed',
            error.error?.message || 'Unable to load contacts.'
          );
        }
      });
  }

  // Edit Contact
  editContact(ccid: number): void {
    if (this.readOnly || this.isLoading() || this.isSaving()) return;
    if (!Number.isSafeInteger(ccid) || ccid <= 0) return;
    const clientId = this.clientId;
    const version = this.requestVersion;
    this.isLoading.set(true);
    this.http.get<ApiResponse<ClientContact>>(
      `${this.contactsEndpoint}/${clientId}/contacts/${ccid}`
    )
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (version === this.requestVersion) {
            this.isLoading.set(false);
          }
        })
      )
      .subscribe({
        next: response => {
          if (version !== this.requestVersion) return;
          if (!response.success || !response.data) {
            showMessage(
              this.messages,
              'error',
              'Load Failed',
              response.message || 'Unable to load contact.'
            );
            return;
          }
          const contact = response.data;
          if (contact.clientId !== clientId) {
            showMessage(
              this.messages,
              'error',
              'Invalid Contact',
              'This contact does not belong to the selected client.'
            );
            return;
          }
          this.editingId.set(contact.ccid);
          this.contactForm.patchValue({
            contactName: contact.contactName ?? '',
            designation: contact.designation ?? '',
            code: contact.code ?? '+1',
            contactNumber: (contact.contactNumber ?? '').replace(/\D/g, ''),
            extension: contact.extension ?? '',
            emailId: contact.emailId ?? ''
          });
          this.contactForm.markAsPristine();
          this.contactForm.markAsUntouched();
          this.applyReadOnly();
        },
        error: (error: HttpErrorResponse) => {
          if (version !== this.requestVersion) return;
          showMessage(
            this.messages,
            'error',
            'Load Failed',
            error.error?.message || 'Unable to load contact details.'
          );
        }
      });
  }

  // Save Contact
  save(): void {
    if (this.readOnly || this.isSaving() || this.isLoading()) return;
    if (this.clientId <= 0) {
      showMessage(
        this.messages,
        'warn',
        'Client Required',
        'Please save Client Demographics before adding contacts.'
      );
      return;
    }
    this.contactForm.markAllAsTouched();
    if (this.contactForm.invalid) {
      showMessage(
        this.messages,
        'warn',
        'Validation Required',
        'Please complete all required contact fields.'
      );
      return;
    }
    const values = this.contactForm.getRawValue();
    const isUpdate = this.editingId() !== null;
    const clientId = this.clientId;
    const version = this.requestVersion;
    const payload = {
      ccid: this.editingId() ?? 0,
      clientId,
      contactName: values.contactName.trim(),
      designation: values.designation.trim(),
      code: values.code,
      contactNumber: values.contactNumber,
      extension: values.extension.trim() || null,
      emailId: values.emailId.trim()
    };
    this.isSaving.set(true);
    this.http.post<ApiResponse<unknown>>(`${this.contactsEndpoint}/${clientId}/contacts`, payload)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isSaving.set(false))
      )
      .subscribe({
        next: response => {
          if (version !== this.requestVersion) return;
          if (!response.success) {
            showMessage(
              this.messages,
              'error',
              isUpdate ? 'Update Failed' : 'Save Failed',
              response.message || 'Unable to save contact.'
            );
            return;
          }
          showMessage(
            this.messages,
            'success',
            isUpdate ? 'Contact Updated' : 'Contact Added',
            response.message || 'Contact saved successfully.'
          );
          this.cancelEdit();
          this.loadContacts();
        },
        error: (error: HttpErrorResponse) => {
          if (version !== this.requestVersion) return;
          showMessage(
            this.messages,
            'error',
            isUpdate ? 'Update Failed' : 'Save Failed',
            error.error?.message || 'Unable to save contact.'
          );
        }
      });
  }

  // Delete Contact
  deleteContact(ccid: number): void {
    if (this.readOnly || this.isDeleting() || this.isSaving() || this.isLoading()) return;
    if (!Number.isSafeInteger(ccid) || ccid <= 0) {
      showMessage(this.messages, 'error', 'Invalid Contact', 'Contact ID is missing.');
      return;
    }
    const contact = this.contacts().find(item => item.ccid === ccid);
    this.confirmationService.confirm({
      header: 'Delete Contact',
      message: `Are you sure you want to delete ${contact?.contactName ?? 'this contact'}?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'connect-dialog-delete',
      rejectButtonStyleClass: 'connect-dialog-cancel',
      accept: () => {
        if (this.isDeleting()) return;
        const clientId = this.clientId;
        const version = this.requestVersion;
        this.isDeleting.set(true);
        this.http.delete<ApiResponse<unknown> | null>(
          `${this.contactsEndpoint}/${clientId}/contacts/${ccid}`
        )
          .pipe(
            takeUntilDestroyed(this.destroyRef),
            finalize(() => this.isDeleting.set(false))
          )
          .subscribe({
            next: response => {
              if (version !== this.requestVersion || clientId !== this.clientId) return;
              if (response?.success === false) {
                showMessage(
                  this.messages,
                  'error',
                  'Delete Failed',
                  response.message || 'Unable to delete contact.'
                );
                return;
              }
              showMessage(
                this.messages,
                'success',
                'Contact Deleted',
                response?.message || 'Contact deleted successfully.'
              );
              if (this.editingId() === ccid) {
                this.cancelEdit();
              }
              this.loadContacts();
            },
            error: (error: HttpErrorResponse) => {
              if (version !== this.requestVersion) return;
              showMessage(
                this.messages,
                'error',
                'Delete Failed',
                error.error?.message || 'Unable to delete contact.'
              );
            }
          });
      }
    });
  }

  // Reset Form
  cancelEdit(): void {
    this.editingId.set(null);
    this.contactForm.reset();
    this.applyReadOnly();
  }

  // Excel Export
  async exportExcel(): Promise<void> {
    const records = this.filteredContacts();
    if (!records.length) {
      showMessage(this.messages, 'warn', 'No Data', 'No contacts available to export.');
      return;
    }
    try {
      await this.excelExport.export({
        fileName: `CONNECT_Client_Contacts_${this.clientId}.xlsx`,
        sheetName: 'Client Contacts',
        columns: [
          { header: 'Contact Name', key: 'contactName', width: 30 },
          { header: 'Designation', key: 'designation', width: 30 },
          { header: 'Contact Number', key: 'contactNumber', width: 20, type: 'phone' },
          { header: 'Email ID', key: 'emailId', width: 40 }
        ],
        data: records
      });
    } catch (error) {
      console.error('Client contacts Excel export failed:', error);
      showMessage(
        this.messages,
        'error',
        'Export Failed',
        'Unable to export contacts.'
      );
    }
  }
}
