
import { Component, DestroyRef, EventEmitter, HostListener, Input, Output, computed, effect, inject, signal, untracked } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Router, RouterLink, RouterLinkActive, NavigationEnd } from '@angular/router';
import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { filter } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SessionStateService } from '../../core/services/session-state.service';
import { getSidebarProjectsByRole } from '../data/sidebar-menu.data';
import { SidebarProject, SidebarMenuItem } from '../../core/interface/sidebar-menu.models';
import { SoftSkillsService } from '../../core/services/soft-skills.service';
import { buildSoftSkillsResourceMenu } from '../data/soft-skills-sidebar.mapper';
import { ClientSelectionService } from '../../core/services/client-selection.service';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, NgTemplateOutlet, CdkConnectedOverlay, CdkOverlayOrigin],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss'
})

export class Sidebar {
  private readonly router = inject(Router);
  private readonly sessionState = inject(SessionStateService);
  private _collapsed = false;
  private readonly clientSelection = inject(ClientSelectionService);

  // Sidebar collapse is controlled by MainLayout
  @Input()
  set collapsed(value: boolean) {
    this._collapsed = value;
    if (!value) this.closeFlyout();
  }

  get collapsed(): boolean {
    return this._collapsed;
  }

  @Output() menuSelected = new EventEmitter<void>();

  // Role-based sidebar projects
  // Role-based and client-based sidebar projects
  readonly projects = computed<SidebarProject[]>(() => {
    const baseProjects = getSidebarProjectsByRole(
      this.sessionState.userRole(),
      this.clientSelection.hasSelectedClient()
    );

    const dynamicItems = this.softSkillsItems();

    return baseProjects.map(project => {
      if (project.id !== 'learn-hub') {
        return project;
      }

      return {
        ...project,
        items: this.mergeSoftSkillsItems(project.items, dynamicItems)
      };
    });
  });

  // Sidebar menu state
  readonly activeProject = signal<string | null>(null);
  readonly openPath = signal<string[]>([]);

  // Floating menu state for collapsed sidebar
  readonly flyoutProject = signal<SidebarProject | null>(null);
  readonly flyoutOrigin = signal<CdkOverlayOrigin | null>(null);

  private readonly destroyRef = inject(DestroyRef);
  private readonly softSkillsService = inject(SoftSkillsService);

  private readonly resourceMenuId =
    'learn-hub-soft-skills-resource-center';

  readonly softSkillsItems = signal<SidebarMenuItem[]>([]);
  readonly loadingSoftSkillsSidebar = signal(false);

  // CDK overlay positions
  readonly flyoutPositions: ConnectedPosition[] = [
    {
      originX: 'end',
      originY: 'top',
      overlayX: 'start',
      overlayY: 'top',
      offsetX: 12,
      offsetY: 0
    },
    {
      originX: 'end',
      originY: 'bottom',
      overlayX: 'start',
      overlayY: 'bottom',
      offsetX: 12,
      offsetY: 0
    }
  ];

  constructor() {
    // Update menu when route changes
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe(event => {
        this.closeFlyout();
        this.syncMenuWithRoute(event.urlAfterRedirects);
      });

    // Update menu when logged-in role changes
    effect(() => {
      const availableProjects = this.projects();

      // Avoid tracking menu state Signals
      untracked(() => {
        const activeId = this.activeProject();

        // Remove selection if no longer permitted
        if (activeId && !availableProjects.some(project => project.id === activeId)) {
          this.activeProject.set(null);
          this.openPath.set([]);
        }

        const currentFlyout = this.flyoutProject();
        if (currentFlyout) {
          const updatedProject = availableProjects.find(project => project.id === currentFlyout.id);

          if (updatedProject) {
            this.flyoutProject.set(updatedProject);
          } else {
            this.closeFlyout();
          }
        }

        // Open project matching current route
        this.syncMenuWithRoute(this.router.url);

        // Default to first permitted project
        if (!this.activeProject() && availableProjects.length > 0) {
          this.activeProject.set(availableProjects[0].id);
        }
      });
    });

    effect(() => {

      const hasLearnHubAccess =
        getSidebarProjectsByRole(
          this.sessionState.userRole()
        ).some(project => project.id === 'learn-hub');

      untracked(() => {

        if (hasLearnHubAccess) {
          this.loadSoftSkillsSidebar();
        } else {
          this.softSkillsItems.set([]);
        }

      });
    });
  }

  // Open project normally or display floating menu
  toggleProject(project: SidebarProject, origin: CdkOverlayOrigin): void {
    if (this.collapsed) {
      if (this.flyoutProject()?.id === project.id) {
        this.closeFlyout();
        return;
      }

      this.activeProject.set(project.id);
      this.openPath.set([]);
      this.flyoutOrigin.set(origin);
      this.flyoutProject.set(project);
      return;
    }

    const isOpen = this.activeProject() === project.id;
    this.activeProject.set(isOpen ? null : project.id);
    this.openPath.set([]);
    this.closeFlyout();
  }

  isProjectOpen(id: string): boolean {
    return this.activeProject() === id;
  }

  // Only one nested menu path remains open
  toggleMenu(item: SidebarMenuItem, ancestors: string[]): void {
    if (!item.children?.length) return;

    const current = this.openPath();
    if (current.includes(item.id)) {
      this.openPath.set([...ancestors]);
    } else {
      this.openPath.set([...ancestors, item.id]);
    }
  }

  isMenuOpen(id: string): boolean {
    return this.openPath().includes(id);
  }

  getChildAncestors(ancestors: string[], itemId: string): string[] {
    return [...ancestors, itemId];
  }

  submenuId(id: string): string {
    return `submenu-${id}`;
  }

  // Close floating menu after navigation
  onMenuSelected(): void {
    this.closeFlyout();
    this.menuSelected.emit();
  }

  closeFlyout(): void {
    this.flyoutProject.set(null);
    this.flyoutOrigin.set(null);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeFlyout();
  }

  // Expand parent menus for active route
  private syncMenuWithRoute(url: string): void {
    const cleanUrl = url.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';

    for (const project of this.projects()) {
      const path = this.findMenuPath(project.items, cleanUrl, []);
      if (path !== null) {
        this.activeProject.set(project.id);
        this.openPath.set(path);
        return;
      }
    }
  }

  // Find nested menu path
  private findMenuPath(
    items: SidebarMenuItem[],
    route: string,
    ancestors: string[]
  ): string[] | null {
    for (const item of items) {
      if (item.route === route) return ancestors;

      if (item.children?.length) {
        const found = this.findMenuPath(item.children, route, [...ancestors, item.id]);
        if (found !== null) return found;
      }
    }
    return null;
  }


  private mergeSoftSkillsItems(
    items: SidebarMenuItem[],
    dynamicItems: SidebarMenuItem[]
  ): SidebarMenuItem[] {

    return items.map(item => {

      if (item.id === 'learn-hub-soft-skills') {

        return {
          ...item,
          children: [
            ...dynamicItems,
            ...(item.children ?? [])
          ]
        };
      }

      if (item.children?.length) {

        return {
          ...item,
          children: this.mergeSoftSkillsItems(
            item.children,
            dynamicItems
          )
        };
      }

      return item;
    });
  }

  loadSoftSkillsSidebar(): void {

    this.loadingSoftSkillsSidebar.set(true);

    this.softSkillsService.getSidebar()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({

        next: response => {

          this.loadingSoftSkillsSidebar.set(false);

          if (!response.success) {
            console.error(
              'Unable to load Soft Skills sidebar:',
              response.message
            );
            return;
          }

          const items = buildSoftSkillsResourceMenu(
            response.data ?? []
          );

          this.softSkillsItems.set(items);

          // Restore expanded state for current route
          this.syncMenuWithRoute(this.router.url);
        },

        error: error => {

          this.loadingSoftSkillsSidebar.set(false);

          console.error(
            'Soft Skills sidebar API failed:',
            error
          );
        }
      });
  }
}
