
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, HostListener, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { environment } from '../../../../environments/environment';
import { SoftSkillsService } from '../../../core/services/soft-skills.service';
import { SoftSkillsSidebarRecord } from '../../../layouts/data/soft-skills-sidebar.mapper';
import { SoftSkillsTrackedVideo } from '../soft-skills-tracked-video/soft-skills-tracked-video';
import { SoftSkillsSlide } from '../training-setting/training-setting';

@Component({
  selector: 'app-soft-skills-content',
  standalone: true,
  imports: [SoftSkillsTrackedVideo],
  templateUrl: './soft-skills-content.html'
})
export class SoftSkillsContent {
  private readonly route = inject(ActivatedRoute);
  private readonly service = inject(SoftSkillsService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly emailEtiquetteId = 8;
  private readonly usaIntroductionId = 16;
  private requestVersion = 0;

  readonly vId = signal(0);
  readonly contentTitle = signal('Soft Skills Content');
  readonly loading = signal(false);
  readonly errorMessage = signal('');
  readonly isEmailEtiquette = computed(() => this.vId() === this.emailEtiquetteId);
  readonly isUsaIntroduction = computed(() => this.vId() === this.usaIntroductionId);
  readonly isSlideContent = computed(() => this.isEmailEtiquette() || this.isUsaIntroduction());
  readonly isVideo = signal(false);

  readonly slides = signal<SoftSkillsSlide[]>([]);
  readonly currentIndex = signal(0);
  readonly imageFailed = signal(false);
  readonly currentSlide = computed(() => this.slides()[this.currentIndex()] ?? null);
  readonly totalSlides = computed(() => this.slides().length);
  readonly displaySlideNumber = computed(() => this.totalSlides() > 0 ? this.currentIndex() + 1 : 0);
  readonly canGoPrevious = computed(() => this.currentIndex() > 0);
  readonly canGoNext = computed(() => this.totalSlides() > 0 && this.currentIndex() < this.totalSlides() - 1);
  readonly slideProgress = computed(() => this.totalSlides() > 0 ? Math.round((this.displaySlideNumber() / this.totalSlides()) * 100) : 0);

  constructor() {
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(params => {
        const rawId = params.get('vId');
        const id = rawId === null ? 0 : Number(rawId);

        ++this.requestVersion;
        this.resetContent();

        if (!Number.isSafeInteger(id) || id <= 0) {
          this.vId.set(0);
          this.errorMessage.set('Invalid training ID.');
          return;
        }

        this.vId.set(id);

        if (this.isSlideContent()) {
          this.loadSlides();
        } else {
          this.loadContent();
        }
      });
  }

  private resetContent(): void {
    this.loading.set(false);
    this.errorMessage.set('');
    this.contentTitle.set('Soft Skills Content');
    this.slides.set([]);
    this.currentIndex.set(0);
    this.imageFailed.set(false);
    this.isVideo.set(false);
  }

  loadSlides(): void {
    if (!this.isSlideContent()) return;

    const version = ++this.requestVersion;
    const isEmail = this.isEmailEtiquette();

    this.loading.set(true);
    this.errorMessage.set('');
    this.isVideo.set(false);
    this.slides.set([]);
    this.currentIndex.set(0);
    this.imageFailed.set(false);
    this.contentTitle.set(isEmail ? 'Email Etiquette' : 'USA Introduction');

    const request$ = isEmail
      ? this.service.getEmailEtiquetteSlides()
      : this.service.getUsaIntroductionSlides();

    request$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {
          if (version !== this.requestVersion) return;

          this.loading.set(false);

          if (!response.success) {
            this.errorMessage.set(response.message || 'Unable to load training slides.');
            return;
          }

          const records = response.data ?? [];
          const slideData = records
            .filter(slide => Number.isSafeInteger(slide.slideNumber) && slide.slideNumber > 0 && !!slide.imageUrl?.trim())
            .map(slide => ({ ...slide, imageUrl: this.resolveImageUrl(slide.imageUrl) }))
            .filter(slide => !!slide.imageUrl)
            .sort((a, b) => a.slideNumber - b.slideNumber);

          if (records.length > 0 && slideData.length === 0) {
            this.errorMessage.set('Slide image URLs are invalid or unsupported. Please check the API response.');
            return;
          }

          this.slides.set(slideData);
          this.currentIndex.set(0);
          this.imageFailed.set(false);
        },
        error: (error: HttpErrorResponse) => {
          if (version !== this.requestVersion) return;
          this.loading.set(false);
          this.showError(error);
        }
      });
  }

  loadContent(): void {
    const currentId = this.vId();
    const version = ++this.requestVersion;

    this.loading.set(true);
    this.errorMessage.set('');
    this.isVideo.set(false);

    this.service.getSidebar()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {
          if (version !== this.requestVersion) return;

          this.loading.set(false);

          if (!response.success) {
            this.errorMessage.set(response.message || 'Unable to load training content.');
            return;
          }

          const record = this.findContent(response.data ?? [], currentId);

          if (!record || record.active !== 1) {
            this.errorMessage.set('Training content not found.');
            return;
          }

          this.contentTitle.set(record.training?.trim() || 'Soft Skills Content');

          if (record.vFlag === 1) {
            this.configureVideo(record);
          }
        },
        error: (error: HttpErrorResponse) => {
          if (version !== this.requestVersion) return;
          this.loading.set(false);
          this.showError(error);
        }
      });
  }

  private findContent(records: SoftSkillsSidebarRecord[], id: number): SoftSkillsSidebarRecord | null {
    for (const record of records) {
      if (record.vId === id) return record;

      if (record.children?.length) {
        const found = this.findContent(record.children, id);
        if (found) return found;
      }
    }

    return null;
  }

  private configureVideo(record: SoftSkillsSidebarRecord): void {
    const id = record.videoId?.trim();

    if (!id || !/^[1-9]\d*$/.test(id)) {
      this.errorMessage.set('A valid Vimeo Video ID is not configured.');
      return;
    }

    this.isVideo.set(true);
  }

  private resolveImageUrl(imageUrl: string): string {
    const imagePath = imageUrl?.trim();
    if (!imagePath) return '';

    try {
      const apiUrl = new URL(environment.apiBaseUrl);
      const normalizedPath = imagePath.startsWith('~/') ? imagePath.substring(1) : imagePath;
      const url = new URL(normalizedPath, `${apiUrl.origin}/`);

      if (!['http:', 'https:'].includes(url.protocol) || url.origin !== apiUrl.origin) return '';

      return url.href;
    } catch {
      return '';
    }
  }

  refresh(): void {
    if (this.loading() || this.vId() <= 0) return;

    if (this.isSlideContent()) {
      this.loadSlides();
    } else {
      this.loadContent();
    }
  }

  selectSlide(index: number): void {
    if (!Number.isInteger(index) || index < 0 || index >= this.totalSlides()) return;

    this.currentIndex.set(index);
    this.imageFailed.set(false);
  }

  previousSlide(): void {
    if (this.canGoPrevious()) this.selectSlide(this.currentIndex() - 1);
  }

  nextSlide(): void {
    if (this.canGoNext()) this.selectSlide(this.currentIndex() + 1);
  }

  firstSlide(): void {
    if (this.totalSlides() > 0) this.selectSlide(0);
  }

  lastSlide(): void {
    if (this.totalSlides() > 0) this.selectSlide(this.totalSlides() - 1);
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (!this.isSlideContent() || this.loading() || this.totalSlides() === 0 ||
      event.altKey || event.ctrlKey || event.metaKey) return;

    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, button, a, [contenteditable="true"]')) return;

    switch (event.key) {
      case 'ArrowLeft':
        if (this.canGoPrevious()) {
          event.preventDefault();
          this.previousSlide();
        }
        break;
      case 'ArrowRight':
        if (this.canGoNext()) {
          event.preventDefault();
          this.nextSlide();
        }
        break;
      case 'Home':
        event.preventDefault();
        this.firstSlide();
        break;
      case 'End':
        event.preventDefault();
        this.lastSlide();
        break;
    }
  }

  onImageError(): void {
    this.imageFailed.set(true);
  }

  onImageLoad(): void {
    this.imageFailed.set(false);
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
