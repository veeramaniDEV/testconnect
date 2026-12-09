
import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { ProgressBarModule } from 'primeng/progressbar';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { EMPTY, Subject, catchError, finalize, switchMap } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { UserRole } from '../../../core/enums/user-role.enum';
import { SessionStateService } from '../../../core/services/session-state.service';
import { SoftSkillsService } from '../../../core/services/soft-skills.service';

export interface SoftSkillsDashboardVideo {
  vId: number;
  videoTitle: string;
  orderId: number;
  isCompleted: boolean;
  completedOn: string | null;
}

export interface SoftSkillsDashboardResponse {
  requiredVideos: number;
  completedVideos: number;
  pendingVideos: number;
  completionPercentage: number;
  certificatesEarned: number;
  certificateEligible: boolean;
  employeeName: string;
  completionDate: string | null;
  videos: SoftSkillsDashboardVideo[];
}

export interface UserLookupDto {
  userId: number;
  fullName: string;
}

export interface UserDropdownResponseDto {
  user_ID: number;
  username: string | null;
  first_Name: string | null;
  last_Name: string | null;
  fullName: string;
}

interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T | null;
}

const LMS_ROLES: readonly UserRole[] = [
  UserRole.SuperAdmin,
  UserRole.Auditor,
  UserRole.User,
  UserRole.Client,
  UserRole.TeamLead,
  UserRole.Manager,
  UserRole.LMSAdmin,
  UserRole.Bot,
  UserRole.PracticeLead
];

@Component({
  selector: 'app-soft-skills-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, SelectModule, TableModule, ProgressBarModule, TagModule, ButtonModule],
  templateUrl: './soft-skills-dashboard.html'
})
export class SoftSkillsDashboard implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly service = inject(SoftSkillsService);
  private readonly session = inject(SessionStateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dashboardRequests = new Subject<number | null>();

  private readonly baseUrl = environment.apiBaseUrl;
  private readonly usersUrl = `${this.baseUrl}/api/users`;

  readonly isSuperAdmin = computed(() => this.session.userRole() === UserRole.SuperAdmin);
  readonly isLMSAdmin = computed(() => this.session.userRole() === UserRole.LMSAdmin);

  readonly canSelectEmployee = computed(() => this.isSuperAdmin() || this.isLMSAdmin());

  readonly canViewDashboard = computed(() => {
    const role = this.session.userRole();
    return role != null && LMS_ROLES.includes(role);
  });

  readonly canViewOwnDashboard = computed(() =>
    this.canViewDashboard() && !this.canSelectEmployee()
  );

  readonly users = signal<UserLookupDto[]>([]);
  readonly selectedUserId = signal<number | null>(null);
  readonly usersLoading = signal(false);
  readonly userErrorMessage = signal('');

  readonly dashboard = signal<SoftSkillsDashboardResponse | null>(null);
  readonly loading = signal(false);
  readonly errorMessage = signal('');

  readonly completionPercentage = computed(() => {
    const value = this.dashboard()?.completionPercentage ?? 0;
    return Math.max(0, Math.min(100, value));
  });

  readonly requiredVideos = computed(() => this.dashboard()?.requiredVideos ?? 0);
  readonly completedVideos = computed(() => this.dashboard()?.completedVideos ?? 0);
  readonly pendingVideos = computed(() => this.dashboard()?.pendingVideos ?? 0);
  readonly certificatesEarned = computed(() => this.dashboard()?.certificatesEarned ?? 0);
  readonly certificateEligible = computed(() => this.dashboard()?.certificateEligible ?? false);
  readonly videos = computed(() => this.dashboard()?.videos ?? []);

  readonly canRefresh = computed(() =>
    !this.loading() && (
      this.canViewOwnDashboard() ||
      (this.canSelectEmployee() && this.selectedUserId() !== null)
    )
  );

  readonly page = signal(1);
  readonly pageSize = signal(10);
  readonly pageSizeOptions = [10, 25, 50, 100];

  readonly totalRecords = computed(() => this.videos().length);
  readonly totalPages = computed(() => Math.ceil(this.totalRecords() / this.pageSize()));
  readonly from = computed(() => this.totalRecords() === 0 ? 0 : (this.page() - 1) * this.pageSize() + 1);
  readonly to = computed(() => Math.min(this.page() * this.pageSize(), this.totalRecords()));

  readonly pages = computed(() => {
    const total = this.totalPages();
    const current = this.page();
    const start = Math.max(1, Math.min(current - 2, total - 4));
    const end = Math.min(total, start + 4);
    return Array.from({ length: Math.max(0, end - start + 1) }, (_, index) => start + index);
  });

  readonly pagedVideos = computed(() => {
    const start = (this.page() - 1) * this.pageSize();
    return this.videos().slice(start, start + this.pageSize());
  });

  ngOnInit(): void {
    this.initializeDashboardRequests();

    if (this.canSelectEmployee()) {
      this.loadUsers();
    } else if (this.canViewOwnDashboard()) {
      this.dashboardRequests.next(null);
    }
  }

  private initializeDashboardRequests(): void {
    this.dashboardRequests
      .pipe(
        switchMap(userId => {
          this.dashboard.set(null);
          this.errorMessage.set('');
          this.page.set(1);

          if (!this.canViewDashboard() || (this.canSelectEmployee() && userId === null)) {
            this.loading.set(false);
            return EMPTY;
          }

          this.loading.set(true);

          return this.service.getDashboard(
            this.canSelectEmployee() ? userId ?? undefined : undefined
          ).pipe(
            catchError((error: HttpErrorResponse) => {
              this.showError(error);
              return EMPTY;
            }),
            finalize(() => this.loading.set(false))
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(response => {
        if (!response.success) {
          this.dashboard.set(null);
          this.errorMessage.set(response.message || 'Unable to load the dashboard.');
          return;
        }

        if (!response.data) {
          this.dashboard.set(null);
          this.errorMessage.set('Dashboard data is not available.');
          return;
        }

        this.dashboard.set({
          ...response.data,
          videos: response.data.videos ?? []
        });

        this.page.set(1);
      });
  }

  loadUsers(): void {
    if (!this.canSelectEmployee() || this.usersLoading()) return;

    this.usersLoading.set(true);
    this.userErrorMessage.set('');

    this.http.get<ApiResponse<UserDropdownResponseDto[]>>(this.usersUrl)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.usersLoading.set(false))
      )
      .subscribe({
        next: response => {
          if (!response.success) {
            this.users.set([]);
            this.userErrorMessage.set(response.message || 'Unable to load employees.');
            return;
          }

          const users = (response.data ?? [])
            .filter(user => Number.isSafeInteger(user.user_ID) && user.user_ID > 0)
            .map(user => ({
              userId: user.user_ID,
              fullName: user.fullName?.trim()
                || [user.first_Name, user.last_Name].filter(Boolean).join(' ').trim()
                || user.username?.trim()
                || `User ${user.user_ID}`
            }))
            .sort((a, b) => a.fullName.localeCompare(b.fullName));

          this.users.set(users);
        },
        error: (error: HttpErrorResponse) => {
          this.users.set([]);

          const message: unknown = error.error?.message;
          this.userErrorMessage.set(
            typeof message === 'string' && message.trim()
              ? message
              : 'Unable to retrieve the employee list.'
          );
        }
      });
  }

  onUserChange(userId: number | null): void {
    if (!this.canSelectEmployee()) return;

    const selectedId = userId !== null && Number.isSafeInteger(userId) && userId > 0
      ? userId
      : null;

    this.selectedUserId.set(selectedId);
    this.dashboard.set(null);
    this.errorMessage.set('');
    this.page.set(1);
    this.dashboardRequests.next(selectedId);
  }

  refresh(): void {
    if (!this.canRefresh()) return;

    this.dashboardRequests.next(
      this.canSelectEmployee() ? this.selectedUserId() : null
    );
  }

  goTo(page: number): void {
    if (!Number.isInteger(page) || page < 1 || page > this.totalPages() || page === this.page()) return;
    this.page.set(page);
  }

  onPageSizeChange(size: number | string): void {
    const newSize = Number(size);
    if (!this.pageSizeOptions.includes(newSize)) return;

    this.pageSize.set(newSize);
    this.page.set(1);
  }

  getStatusSeverity(isCompleted: boolean): 'success' | 'warn' {
    return isCompleted ? 'success' : 'warn';
  }

  private showError(error: HttpErrorResponse): void {
    const message: unknown = error.error?.message;

    this.errorMessage.set(
      typeof message === 'string' && message.trim()
        ? message
        : 'Unable to communicate with the API. Please try again.'
    );
  }
}
