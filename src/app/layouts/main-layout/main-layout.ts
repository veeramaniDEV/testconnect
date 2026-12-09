
import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { Sidebar } from '../sidebar/sidebar';
import { Header } from '../header/header';
import { Footer } from '../footer/footer';
import { SessionStateService } from '../../core/services/session-state.service';
import { UserRole } from '../../core/enums/user-role.enum';

@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [RouterLink, RouterOutlet, Sidebar, Header, Footer],
  templateUrl: './main-layout.html',
  styleUrl: './main-layout.scss'
})

export class MainLayout {
  private readonly sessionState = inject(SessionStateService);

  // Mobile sidebar visibility
  readonly sidebarOpen = signal(false);

  // Desktop sidebar: expanded by default
  readonly sidebarCollapsed = signal(false);

  // Dashboard route based on logged-in user role
  readonly logoRoute = computed(() =>
    this.sessionState.userRole() === UserRole.Client
      ? '/app/connect-portal/dashboard'
      : '/app/connect/dashboard'
  );

  toggleSidebar(): void {
    if (window.innerWidth >= 1024) {
      this.sidebarCollapsed.update(value => !value);
    } else {
      this.sidebarOpen.update(value => !value);
    }
  }

  closeSidebar(): void {
    this.sidebarOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeSidebar();
  }

  @HostListener('window:resize')
  onResize(): void {
    if (window.innerWidth >= 1024) {
      this.closeSidebar();
    }
  }
}
