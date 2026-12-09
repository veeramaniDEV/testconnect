import { Component, DestroyRef, ViewChild, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { ToastModule } from 'primeng/toast';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ConfirmationService, MessageService } from 'primeng/api';
import { environment } from '../../../../environments/environment';
import { GlobalTable, GridActionEvent } from '../../../shared/components/global-table/global-table';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { TooltipModule } from 'primeng/tooltip';

export interface UserRecord {
  user_ID: number;
  username: string;
  first_Name: string | null;
  last_Name: string | null;
  title: string | null;
  email: string | null;
  phone: string | null;
  reporting_manager: string | null;
  is_Manager: string | null;
  role_Id: number;
  roleName: string | null;
  active: boolean;
  location: string | null;
  [key: string]: any;
}

@Component({
  selector: 'app-user-list',
  standalone: true,
  imports: [
    GlobalTable,
    ButtonModule,
    ToastModule,
    ConfirmDialogModule,
    TooltipModule
  ],
  providers: [ConfirmationService, MessageService],
  templateUrl: './user-list.html',
  styleUrl: './user-list.scss'
})

export class UserList {
  private readonly router = inject(Router);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);

  readonly isDeleting = signal(false);
  readonly endpoint = `${environment.apiBaseUrl}/api/users/grid`;

  @ViewChild(GlobalTable) grid?: GlobalTable<UserRecord>;

  addUser(): void {
    void this.router.navigateByUrl('/app/connect/setting/user-management/add');
  }

  // Handle API-defined action names
  onAction(event: GridActionEvent<Record<string, any>>): void {
    const user = event.row as UserRecord;

    switch (event.method) {
      case 'viewUser':
        this.viewUser(user);
        break;

      case 'editUser':
        this.editUser(user);
        break;

      case 'deleteUser':
        this.deleteUser(user);
        break;

      case 'deactivateUser':
        this.deleteUser(user);
        break;

      default:
        this.messageService.add({
          severity: 'warn',
          summary: 'Action Not Configured',
          detail: `No handler is configured for ${event.method}.`,
          life: 1000
        });
    }
  }

  viewUser(user: UserRecord): void {
    void this.router.navigate(
      ['/app/connect/setting/user-management', user.user_ID, 'edit'],
      { queryParams: { mode: 'view' } }
    );
  }

  editUser(user: UserRecord): void {
    void this.router.navigate(
      ['/app/connect/setting/user-management', user.user_ID, 'edit']
    );
  }

  deleteUser(user: UserRecord): void {
    if (this.isDeleting()) return;
    this.confirmationService.confirm({
      header: 'Delete User',
      message: `Are you sure you want to delete ${user.first_Name ?? ''} ${user.last_Name ?? ''}?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'connect-dialog-delete',
      rejectButtonStyleClass: 'connect-dialog-cancel',
      accept: () => {
        this.isDeleting.set(true);

        this.http.delete<{
          success?: boolean;
          message?: string;
        } | null>(`${this.endpoint}/${encodeURIComponent(String(user.user_ID))}`)
          .pipe(
            takeUntilDestroyed(this.destroyRef),
            finalize(() => this.isDeleting.set(false))
          )
          .subscribe({
            next: response => {
              // Supports both 204 No Content and the standard API response wrapper
              if (response?.success === false) {
                this.messageService.add({
                  severity: 'error',
                  summary: 'Delete Failed',
                  detail: response.message || 'Unable to delete user.',
                  life: 1000
                });
                return;
              }

              this.messageService.add({
                severity: 'success',
                summary: 'User Deleted',
                detail: response?.message || 'User deleted successfully.',
                life: 1000
              });

              // Reload GlobalTable from API
              this.grid?.reload();
            },
            error: (error: HttpErrorResponse) => {
              this.messageService.add({
                severity: 'error',
                summary: 'Delete Failed',
                detail: error.error?.message || 'Unable to delete user. Please try again.',
                life: 1000
              });
            }
          });
      }
    });
  }

  resetPassword(user: UserRecord): void {
    this.messageService.add({
      severity: 'info',
      summary: 'Reset Password',
      detail: `Password reset action selected for ${user.username}.`,
      life: 1000
    });
  }

  async exportExcel(): Promise<void> {
    try {
      await this.grid?.exportExcel();
    } catch (error) {
      console.error('Excel export failed:', error);

      this.messageService.add({
        severity: 'error',
        summary: 'Export Failed',
        detail: 'Unable to export users to Excel.',
        life: 1000
      });
    }
  }
}
