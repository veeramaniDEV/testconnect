import { Component, DestroyRef, ElementRef, EventEmitter, HostListener, Input, Output, ViewChild, computed, effect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { SessionStateService } from '../../core/services/session-state.service';
import { UserRole } from '../../core/enums/user-role.enum';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { finalize } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

interface UserProfileResponse {
  first_Name: string | null;
  last_Name: string | null;
  title: string | null;
  email: string | null;
  contentType: string | null;
  photo: string | null;
}

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './header.html',
  styleUrl: './header.scss'
})

export class Header {
  @Input() menuOpen = false;
  @Input() sidebarCollapsed = false;
  @Output() menuToggle = new EventEmitter<void>();
  @ViewChild('profileContainer') profileContainer?: ElementRef<HTMLElement>;

  private readonly router = inject(Router);
  private readonly sessionState = inject(SessionStateService);
  private readonly http = inject(HttpClient);
  // Profile Photo
  private readonly destroyRef = inject(DestroyRef);
  readonly isLoggingOut = signal(false);
  readonly profileOpen = signal(false);


  private photoRequestVersion = 0;

  readonly profileImage = signal<string | null>(null);
  readonly profileDetails = signal<UserProfileResponse | null>(null);

  readonly profileName = computed(() => {
    const user = this.profileDetails();

    const name = [
      user?.first_Name?.trim(),
      user?.last_Name?.trim()
    ].filter(Boolean).join(' ');

    return name || 'User';
  });

  readonly profileEmail = computed(() =>
    this.profileDetails()?.email?.trim() || '-'
  );

  readonly profileInitials = computed(() => {
    const user = this.profileDetails();

    const first = user?.first_Name?.trim()?.charAt(0) ?? '';
    const last = user?.last_Name?.trim()?.charAt(0) ?? '';

    return (first + last).toUpperCase() || 'U';
  });

  // Dynamic role from authenticated session
  readonly userRoleName = computed(() => {
    switch (this.sessionState.userRole()) {
      case UserRole.SuperAdmin:
        return 'Super Admin';
      case UserRole.Client:
        return 'Client';
      case UserRole.Manager:
        return 'Manager';
      case UserRole.TeamLead:
        return 'Team Lead';
      case UserRole.Auditor:
        return 'Auditor';
      case UserRole.User:
        return 'User';
      default:
        return 'Unknown Role';
    }
  });

  constructor() {
    effect(() => {
      const userId = Number(this.sessionState.userId());

      if (Number.isSafeInteger(userId) && userId > 0) {
        this.loadProfilePhoto(userId);
      } else {
        ++this.photoRequestVersion;
        this.clearProfilePhoto();
      }
    });

    this.destroyRef.onDestroy(() => {
      this.clearProfilePhoto();
    });
  }

  // Load User Profile Details and Photo
  private loadProfilePhoto(userId: number): void {
    const version = ++this.photoRequestVersion;

    this.clearProfilePhoto();

    this.http.get<UserProfileResponse>(
      `${environment.apiBaseUrl}/api/users/${userId}/photo`
    ).pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: response => {
        if (version !== this.photoRequestVersion) return;

        this.profileDetails.set(response);

        if (response.photo && response.contentType?.startsWith('image/')) {
          this.profileImage.set(
            `data:${response.contentType};base64,${response.photo}`
          );
        }
      },
      error: error => {
        if (version !== this.photoRequestVersion) return;
        console.error('Profile load failed:', error);
        this.clearProfilePhoto();
      }
    });
  }

  // Clear Profile Details and Photo
  private clearProfilePhoto(): void {
    this.profileImage.set(null);
    this.profileDetails.set(null);
  }

  // Handle Invalid Profile Image
  onProfileImageError(): void {
    this.profileImage.set(null);
  }

  toggleProfile(): void {
    this.profileOpen.update(value => !value);
  }

  closeProfile(): void {
    this.profileOpen.set(false);
  }

  // Clear authenticated session and redirect to Login
  logout(): void {
    if (this.isLoggingOut()) return;

    const refreshToken = this.sessionState.refreshToken();

    // If refresh token is unavailable, clear local session
    if (!refreshToken) {
      this.completeLogout();
      return;
    }

    this.isLoggingOut.set(true);

    this.http.delete(
      `${environment.apiBaseUrl}/api/auth/sessions/current`,
      {
        body: { refreshToken }
      }
    )
      .pipe(
        finalize(() => this.isLoggingOut.set(false))
      )
      .subscribe({
        next: () => {
          this.completeLogout();
        },
        error: error => {
          console.error('Logout API failed:', error);

          // Clear local credentials even if server logout fails
          this.completeLogout();
        }
      });
  }

  // Clear authentication details and navigate to Login
  private completeLogout(): void {
    this.sessionState.clearSession();
    this.profileOpen.set(false);

    void this.router.navigateByUrl('/login', {
      replaceUrl: true
    });
  }


  // Close profile dropdown when clicking outside
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.profileOpen()) return;

    const target = event.target;
    if (target instanceof Node && !this.profileContainer?.nativeElement.contains(target)) {
      this.closeProfile();
    }
  }

  // Close profile dropdown on Escape
  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeProfile();
  }
}
