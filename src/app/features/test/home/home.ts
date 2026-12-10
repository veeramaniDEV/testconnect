// import { Component } from '@angular/core';

// @Component({
//   selector: 'app-home',
//   imports: [],
//   templateUrl: './home.html',
//   styleUrl: './home.scss',
// })
// export class Home {}
import { Component, computed, signal } from '@angular/core';
import { DatePipe } from '@angular/common';

interface HomeAnnouncement {
  title: string;
  description: string;
  icon: string;
  category: string;
  color: string;
  background: string;
  date: string;
}

interface HomeEvent {
  title: string;
  description: string;
  icon: string;
  date: string;
  eventDate: string | null;
  background: string;
  iconColor: string;
}

interface UpcomingFeature {
  title: string;
  description: string;
  icon: string;
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [DatePipe],
  template: `
    <div class="space-y-4">

      <!-- Welcome Banner -->
      <section class="relative overflow-hidden rounded-xl bg-gradient-to-r from-[#58128e] via-[#7c1ac5] to-[#a855f7] p-6 text-white shadow-sm">

        <div class="absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/10"></div>
        <div class="absolute -bottom-24 right-32 h-56 w-56 rounded-full bg-white/5"></div>

        <div class="relative z-10 flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div>
            <div class="mb-2 flex items-center gap-2 text-xs font-medium tracking-widest text-purple-100">
              <i class="pi pi-building"></i>
              COGNET HR SOLUTIONS
            </div>

            <h1 class="text-2xl font-semibold md:text-3xl">
              {{ greeting() }}! Welcome to CONNECT
            </h1>

            <p class="mt-2 text-sm text-purple-100">
              Your workplace. Your people. Your possibilities.
            </p>

            <p class="mt-1 text-xs text-purple-200">
              Stay connected with company news, celebrations and application updates.
            </p>
          </div>

          <div class="flex items-center gap-3 rounded-lg border border-white/20 bg-white/10 px-4 py-3">
            <i class="pi pi-calendar text-2xl"></i>
            <div>
              <div class="text-sm font-semibold">
                {{ today | date:'EEEE' }}
              </div>
              <div class="text-xs text-purple-100">
                {{ today | date:'dd MMMM yyyy' }}
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Summary Cards -->
      <section class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        @for (item of summaryCards(); track item.label) {
          <div class="flex items-center gap-3 rounded-lg border border-surface-200 bg-surface-0 p-4 shadow-sm dark:border-surface-700 dark:bg-surface-900">

            <div class="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg"
                 [class]="item.background">
              <i [class]="item.icon + ' text-xl ' + item.color"></i>
            </div>

            <div>
              <div class="text-xl font-semibold text-surface-800 dark:text-surface-100">
                {{ item.value }}
              </div>
              <div class="text-xs text-surface-500">
                {{ item.label }}
              </div>
            </div>
          </div>
        }
      </section>

      <!-- Celebrations and Events -->
      <section class="space-y-3">

        <div class="flex items-center gap-2">
          <i class="pi pi-calendar text-[#7c1ac5]"></i>
          <h2 class="text-[16px] font-semibold text-[#7c1ac5]">
            Celebrations & Upcoming Events
          </h2>
        </div>

        <div class="grid grid-cols-1 gap-3 md:grid-cols-3">

          @for (event of events(); track event.title) {
            <div class="relative overflow-hidden rounded-xl border border-black/5 p-5 transition-shadow hover:shadow-md"
                 [class]="event.background">

              <div class="absolute -right-5 -top-5 h-24 w-24 rounded-full bg-white/30"></div>

              <div class="relative">
                <div class="mb-3 flex items-start justify-between">
                  <div class="flex h-12 w-12 items-center justify-center rounded-xl bg-white/70 text-2xl">
                    {{ event.icon }}
                  </div>

                  @if (event.eventDate) {
                    <span class="rounded-full bg-white/80 px-3 py-1 text-[11px] font-semibold"
                          [class]="event.iconColor">
                      {{ getDaysRemaining(event.eventDate) }}
                    </span>
                  } @else {
                    <span class="rounded-full bg-white/80 px-3 py-1 text-[11px] font-semibold text-amber-700">
                      Milestone
                    </span>
                  }
                </div>

                <h3 class="text-lg font-semibold text-slate-800">
                  {{ event.title }}
                </h3>

                <p class="mt-1 text-xs font-semibold"
                   [class]="event.iconColor">
                  <i class="pi pi-calendar mr-1"></i>
                  {{ event.date }}
                </p>

                <p class="mt-3 text-sm leading-relaxed text-slate-600">
                  {{ event.description }}
                </p>
              </div>
            </div>
          }
        </div>
      </section>

      <!-- Announcements and Upcoming Features -->
      <div class="grid grid-cols-1 gap-4 xl:grid-cols-12">

        <!-- Latest News -->
        <section class="rounded-xl border border-surface-200 bg-surface-0 shadow-sm dark:border-surface-700 dark:bg-surface-900 xl:col-span-7">

          <div class="flex items-center justify-between border-b border-surface-200 px-4 py-3 dark:border-surface-700">
            <div class="flex items-center gap-2">
              <i class="pi pi-megaphone text-[#7c1ac5]"></i>
              <h2 class="text-[16px] font-semibold text-[#7c1ac5]">
                Latest News & Announcements
              </h2>
            </div>

            <span class="rounded-full bg-purple-50 px-2.5 py-1 text-[11px] font-medium text-purple-700">
              {{ announcements().length }} Updates
            </span>
          </div>

          <div class="divide-y divide-surface-100 dark:divide-surface-700">

            @for (news of announcements(); track news.title) {
              <article class="flex items-start gap-3 px-4 py-4 transition-colors hover:bg-surface-50 dark:hover:bg-surface-800">

                <div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg"
                     [class]="news.background">
                  <i [class]="news.icon + ' text-lg ' + news.color"></i>
                </div>

                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <h3 class="text-sm font-semibold text-surface-800 dark:text-surface-100">
                      {{ news.title }}
                    </h3>

                    <span class="rounded px-2 py-0.5 text-[10px] font-medium"
                          [class]="news.background + ' ' + news.color">
                      {{ news.category }}
                    </span>
                  </div>

                  <p class="mt-1 text-xs leading-relaxed text-surface-500">
                    {{ news.description }}
                  </p>

                  <div class="mt-2 flex items-center gap-1 text-[11px] text-surface-400">
                    <i class="pi pi-info-circle text-[10px]"></i>
                    {{ news.date }}
                  </div>
                </div>
              </article>
            }
          </div>
        </section>

        <!-- Upcoming CONNECT Features -->
        <section class="rounded-xl border border-surface-200 bg-surface-0 shadow-sm dark:border-surface-700 dark:bg-surface-900 xl:col-span-5">

          <div class="flex items-center gap-2 border-b border-surface-200 px-4 py-3 dark:border-surface-700">
            <i class="pi pi-sparkles text-[#7c1ac5]"></i>
            <h2 class="text-[16px] font-semibold text-[#7c1ac5]">
              What's Coming to CONNECT?
            </h2>
          </div>

          <div class="space-y-3 p-4">

            <div class="rounded-lg bg-gradient-to-r from-purple-50 to-violet-50 p-3">
              <div class="flex items-center gap-2 text-sm font-semibold text-purple-800">
                <i class="pi pi-send"></i>
                Building a better CONNECT
              </div>

              <p class="mt-1 text-xs leading-relaxed text-purple-600">
                We are working towards a smarter, faster and more connected digital workplace.
              </p>
            </div>

            @for (feature of upcomingFeatures(); track feature.title) {
              <div class="flex items-start gap-3 rounded-lg border border-surface-200 p-3 dark:border-surface-700">

                <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-purple-50 text-[#7c1ac5]">
                  <i [class]="feature.icon"></i>
                </div>

                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center justify-between gap-1">
                    <h3 class="text-xs font-semibold text-surface-800 dark:text-surface-100">
                      {{ feature.title }}
                    </h3>

                    <span class="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                      Coming Soon
                    </span>
                  </div>

                  <p class="mt-1 text-xs leading-relaxed text-surface-500">
                    {{ feature.description }}
                  </p>
                </div>
              </div>
            }
          </div>
        </section>
      </div>

      <!-- Company Footer Banner -->
      <section class="flex flex-col items-center justify-between gap-3 rounded-xl border border-purple-100 bg-purple-50 px-5 py-4 sm:flex-row">

        <div class="flex items-center gap-3">
          <div class="flex h-11 w-11 items-center justify-center rounded-lg bg-[#7c1ac5] text-white">
            <i class="pi pi-trophy text-xl"></i>
          </div>

          <div>
            <h3 class="text-sm font-semibold text-purple-900">
              19 Years of Excellence, Together!
            </h3>
            <p class="mt-1 text-xs text-purple-700">
              Celebrating people, partnerships, innovation and continuous growth.
            </p>
          </div>
        </div>

        <span class="text-xs font-semibold tracking-wide text-[#7c1ac5]">
          #OneCognet #StayConnected
        </span>
      </section>

    </div>
  `
})
export class Home {
  readonly today = new Date();

  readonly greeting = computed(() => {
    const hour = this.today.getHours();

    if (hour < 12) return 'Good Morning';
    if (hour < 17) return 'Good Afternoon';
    return 'Good Evening';
  });

  // Celebrations and upcoming events
  readonly events = signal<HomeEvent[]>([
    {
      title: 'Merry Christmas',
      description: 'May this festive season bring happiness, peace and wonderful moments to you and your family.',
      icon: '🎄',
      date: '25 December 2026',
      eventDate: '2026-12-25',
      background: 'bg-gradient-to-br from-green-50 to-emerald-100',
      iconColor: 'text-green-700'
    },
    {
      title: 'Happy New Year 2027',
      description: 'Welcome a new year filled with exciting opportunities, fresh goals and shared achievements.',
      icon: '🎆',
      date: '01 January 2027',
      eventDate: '2027-01-01',
      background: 'bg-gradient-to-br from-violet-50 to-purple-100',
      iconColor: 'text-purple-700'
    },
    {
      title: 'Cognet – 19th Anniversary',
      description: 'Celebrating 19 years of commitment, teamwork, innovation and excellence. Thank you for being part of our journey.',
      icon: '🏆',
      date: '19 Years of Excellence',
      eventDate: null,
      background: 'bg-gradient-to-br from-amber-50 to-orange-100',
      iconColor: 'text-amber-700'
    }
  ]);

  // Latest company and application announcements
  readonly announcements = signal<HomeAnnouncement[]>([
    {
      title: 'Welcome to the new CONNECT',
      description: 'Explore a modern digital workplace designed to simplify daily operations and improve the employee experience.',
      icon: 'pi pi-megaphone',
      category: 'Application',
      color: 'text-purple-700',
      background: 'bg-purple-50',
      date: 'Application Update'
    },
    {
      title: 'Christmas & New Year Celebrations',
      description: 'Get ready to celebrate the festive season with happiness, positivity and new opportunities.',
      icon: 'pi pi-gift',
      category: 'Celebration',
      color: 'text-green-700',
      background: 'bg-green-50',
      date: 'December 2026'
    },
    {
      title: 'Cognet – Celebrating 19 Years',
      description: 'A proud milestone celebrating our people, valued partnerships and continuous journey towards excellence.',
      icon: 'pi pi-trophy',
      category: 'Company',
      color: 'text-amber-700',
      background: 'bg-amber-50',
      date: 'Anniversary Special'
    },
    {
      title: 'CONNECT Application Enhancements',
      description: 'Look forward to improved navigation, streamlined workflows and an enhanced application experience.',
      icon: 'pi pi-desktop',
      category: 'Technology',
      color: 'text-blue-700',
      background: 'bg-blue-50',
      date: 'Upcoming Updates'
    }
  ]);

  // Upcoming application features
  readonly upcomingFeatures = signal<UpcomingFeature[]>([
    {
      title: 'Enhanced Production Workspace',
      description: 'A streamlined workspace for production activities, task management and daily operations.',
      icon: 'pi pi-th-large'
    },
    {
      title: 'Improved Analytics & Reporting',
      description: 'Enhanced dashboards and reports to provide meaningful operational insights.',
      icon: 'pi pi-chart-bar'
    },
    {
      title: 'Learn Hub Enhancements',
      description: 'An improved learning experience with better navigation and training management.',
      icon: 'pi pi-book'
    }
  ]);

  // Dashboard summary
  readonly summaryCards = computed(() => [
    {
      label: 'Latest Announcements',
      value: this.announcements().length.toString().padStart(2, '0'),
      icon: 'pi pi-megaphone',
      color: 'text-purple-700',
      background: 'bg-purple-50'
    },
    {
      label: 'Celebrations & Events',
      value: this.events().length.toString().padStart(2, '0'),
      icon: 'pi pi-calendar',
      color: 'text-green-700',
      background: 'bg-green-50'
    },
    {
      label: 'Upcoming Features',
      value: this.upcomingFeatures().length.toString().padStart(2, '0'),
      icon: 'pi pi-sparkles',
      color: 'text-blue-700',
      background: 'bg-blue-50'
    },
    {
      label: 'Years of Excellence',
      value: '19',
      icon: 'pi pi-trophy',
      color: 'text-amber-700',
      background: 'bg-amber-50'
    }
  ]);

  // Calculate event countdown
  getDaysRemaining(eventDate: string): string {
    const [year, month, day] = eventDate.split('-').map(Number);

    const today = new Date();

    const currentDate = Date.UTC(
      today.getFullYear(),
      today.getMonth(),
      today.getDate()
    );

    const targetDate = Date.UTC(year, month - 1, day);
    const days = Math.round((targetDate - currentDate) / 86400000);

    if (days === 0) return 'Today';
    if (days === 1) return 'Tomorrow';
    if (days < 0) return 'Celebrated';

    return `${days} days to go`;
  }
}