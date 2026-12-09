import { Component, DestroyRef, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TabsModule } from 'primeng/tabs';
import { CapaDashboard } from '../capa-dashboard/capa-dashboard';
import { CapaTracker } from '../capa-tracker/capa-tracker';

@Component({
  selector: 'app-capa-landing',
  standalone: true,
  imports: [TabsModule, CapaDashboard, CapaTracker],
  templateUrl: './capa-landing.html',
  styleUrl: './capa-landing.scss',
})

export class CapaLanding {
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly activeTab = signal('0');

  constructor() {
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(params => {
        const tab = params.get('tab');
        this.activeTab.set(tab === '1' ? '1' : '0');
      });
  }

  onTabChange(value: string | number | undefined): void {
    if (value === undefined) return;

    this.activeTab.set(String(value));
  }
}
