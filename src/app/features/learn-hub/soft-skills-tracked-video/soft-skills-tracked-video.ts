import { HttpErrorResponse } from '@angular/common/http';
import {
  AfterViewInit,
  Component,
  DestroyRef,
  ElementRef,
  Input,
  OnChanges,
  SimpleChanges,
  ViewChild,
  inject,
  signal
} from '@angular/core';
import Player from '@vimeo/player';
import { firstValueFrom } from 'rxjs';

import { SoftSkillsService } from '../../../core/services/soft-skills.service';
/**
 * The parent SoftSkillsContent owns navigation and calls [vId].
 * This component owns exactly one Vimeo player and one playback attempt.
 * The API, not the browser, decides whether progress/completion is valid.
 */

export interface SoftSkillsVideoDetails {
  vId: number;
  training: string;
  videoId: string;
  trackCompletion: boolean;
}

export interface VideoPlaybackToken {
  token: string;
}

export interface VideoPlaybackValidation {
  isValid: boolean;
  message: string;
}

export interface VideoHeartbeatRequest {
  vId: number;
  token: string;
  currentTime: number;
}

export interface VideoTokenRequest {
  vId: number;
  token: string;
}

export interface VideoCompletionProgress {
  completedCount: number;
  requiredCount: number;
  certificateEligible: boolean;
  employeeName: string | null;
  completionDate: string | null;
}

@Component({
  selector: 'app-soft-skills-tracked-video',
  standalone: true,
  imports: [],
  templateUrl: './soft-skills-tracked-video.html'
})


export class SoftSkillsTrackedVideo implements AfterViewInit, OnChanges {
  @Input({ required: true }) vId = 0;

  @ViewChild('playerHost', { static: true })
  private playerHost!: ElementRef<HTMLDivElement>;

  private readonly service = inject(SoftSkillsService);
  private readonly destroyRef = inject(DestroyRef);

  // Keep these public signals: the existing HTML binds to each of them.
  readonly video = signal<SoftSkillsVideoDetails | null>(null);
  readonly progress = signal<VideoCompletionProgress | null>(null);
  readonly loading = signal(true);
  readonly errorMessage = signal('');
  readonly violationMessage = signal('');
  readonly saving = signal(false);
  readonly completed = signal(false);
  readonly downloadingCertificate = signal(false);
  readonly certificateErrorMessage = signal('');

  // Preserves the native Vimeo ratio in soft-skills-tracked-video.html.
  readonly videoAspectRatio = signal('16 / 9');
  readonly playerMaxWidth = signal(820);

  private player: Player | null = null;
  private playbackToken: string | null = null;
  private isPlaying = false;
  private sessionStarting = false;
  // Internal Vimeo pause/play calls must not be treated as user actions.
  private internalPlaybackTransition = false;
  private seeking = false;
  private playbackBlocked = false;
  private correctingSeek = false;
  private viewReady = false;
  private destroyed = false;
  private version = 0;

  // Browser-side seek detection only; never used as authoritative credit.
  private lastObservedPosition = 0;
  private lastObservedAt = 0;
  private allowedSeekPosition: number | null = null;

  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private focusTimer: ReturnType<typeof setInterval> | null = null;
  private focusLostAt = 0;
  private lastActivePlaybackAt = 0;
  private lastVimeoProgressPosition = 0;
  private wasHiddenDuringPlayback = false;
  private focusCheckTimeout: ReturnType<typeof setTimeout> | null = null;
  private violationAcknowledged = false;
  private lastPlayerPointerDownAt = 0;
  // Guard remains armed briefly after Vimeo pause, because pause may arrive
  // before visibilitychange when the browser moves to another tab.
  private protectedPlaybackArmed = false;
  private pauseDisarmTimer: ReturnType<typeof setTimeout> | null = null;
  private blurPending = false;
  private pendingHeartbeat: {
    version: number;
    token: string;
    task: Promise<void>;
  } | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      ++this.version;
      this.stopHeartbeat();
      this.disarmProtectedPlayback();
      this.removeFocusListeners();
      const oldPlayer = this.player;
      this.player = null;
      this.playbackToken = null;
      if (oldPlayer) {
        void this.destroyPlayer(oldPlayer);
      }
    });
  }

  ngAfterViewInit(): void {
    this.viewReady = true;
    if (this.vId > 0) {
      void this.loadVideo();
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (this.viewReady && changes['vId'] && !changes['vId'].firstChange) {
      void this.loadVideo();
    }
  }

  private isCurrent(version: number, player?: Player): boolean {
    return !this.destroyed &&
      version === this.version &&
      (!player || this.player === player);
  }

  private async loadVideo(): Promise<void> {
    // IMPORTANT: Increment first, so every callback from the previous player
    // becomes stale immediately, even if destroy() takes some time.
    const version = ++this.version;
    const selectedId = this.vId;
    const oldPlayer = this.player;

    this.stopHeartbeat();
    this.disarmProtectedPlayback();
    this.removeFocusListeners();
    this.player = null;
    this.playbackToken = null;
    this.isPlaying = false;
    this.sessionStarting = false;
    this.internalPlaybackTransition = false;
    this.seeking = false;
    this.playbackBlocked = false;
    this.violationAcknowledged = false;
    this.focusLostAt = 0;
    this.lastActivePlaybackAt = 0;
    this.lastVimeoProgressPosition = 0;
    this.wasHiddenDuringPlayback = false;
    this.blurPending = false;
    this.correctingSeek = false;
    this.allowedSeekPosition = null;
    this.lastObservedPosition = 0;
    this.lastObservedAt = 0;

    // Do not set a pending OLD heartbeat to null and then allow it to mutate
    // a NEW video's state. Every pending task already captures its own token
    // and version, and the new video's heartbeat will not reuse that task.
    this.pendingHeartbeat = null;

    this.loading.set(true);
    this.errorMessage.set('');
    this.violationMessage.set('');
    this.video.set(null);
    this.progress.set(null);
    this.saving.set(false);
    this.completed.set(false);
    this.downloadingCertificate.set(false);
    this.certificateErrorMessage.set('');
    this.videoAspectRatio.set('16 / 9');
    this.playerMaxWidth.set(820);

    if (oldPlayer) {
      await this.destroyPlayer(oldPlayer);
    }
    if (!this.isCurrent(version)) return;

    // Old Vimeo iframes are removed only after destroy completes.
    this.playerHost.nativeElement.replaceChildren();

    if (!Number.isSafeInteger(selectedId) || selectedId <= 0) {
      this.errorMessage.set('Invalid training video ID.');
      this.loading.set(false);
      return;
    }

    try {
      const response = await firstValueFrom(
        this.service.getVideoDetails(selectedId)
      );
      if (!this.isCurrent(version)) return;

      if (!response.success || !response.data) {
        throw new Error(response.message || 'Training video details are unavailable.');
      }

      const details = response.data;
      if (!/^[1-9]\d*$/.test(details.videoId.trim())) {
        throw new Error('A valid numeric Vimeo video ID is not configured.');
      }
      this.video.set(details);
      console.debug('[TrainingFocus] Video configuration', {
        vId: details.vId,
        trackCompletion: details.trackCompletion
      });

      const player = await this.createPlayer(details, version);
      if (!player || !this.isCurrent(version, player)) return;

      if (details.trackCompletion) {
        // Prepare the server session BEFORE exposing the Vimeo Play button.
        // This avoids pausing on the user's first click and trying to resume
        // asynchronously after an HTTP request (which browsers may block).
        await this.preparePlaybackSession(details, version, player);
        if (!this.isCurrent(version, player)) return;

        this.addFocusListeners();
        // Progress failure should not prevent loading/playing the video.
        await this.loadProgress(version);
      }
    } catch (error: unknown) {
      if (this.isCurrent(version)) {
        console.error('Unable to initialize training video:', error);
        this.errorMessage.set(this.getError(error));
        // No valid tracking session: do not allow uncredited playback.
        this.playbackBlocked = true;
        // TypeScript may narrow this.player to null earlier in loadVideo().
        // Read it through an explicit Player | null type to account for
        // assignment inside the awaited createPlayer() method.
        const activePlayer = this.player as Player | null;
        if (activePlayer !== null) {
          void activePlayer.pause().catch(() => undefined);
        }
      }
    } finally {
      if (this.isCurrent(version)) {
        this.loading.set(false);
      }
    }
  }

  private async createPlayer(
    details: SoftSkillsVideoDetails,
    version: number
  ): Promise<Player | null> {
    if (!this.isCurrent(version)) return null;

    const host = this.playerHost.nativeElement;
    // The iframe can take focus when clicked. This event runs before the browser
    // transfers focus, so we can ignore blur caused by using Vimeo controls.
    host.addEventListener('pointerdown', this.onPlayerPointerDown, { capture: true });
    const player = new Player(host, {
      id: Number(details.videoId),
      autoplay: false,
      controls: true,
      background: false,
      responsive: false
    });
    this.player = player;

    try {
      await player.ready();
    } catch (error) {
      await this.destroyPlayer(player);
      if (this.player === player) this.player = null;
      throw error;
    }

    if (!this.isCurrent(version, player)) {
      await this.destroyPlayer(player);
      return null;
    }

    // Read native video dimensions only after the Vimeo player is ready.
    // Failure to read dimensions must not interrupt playback.
    await this.configureVideoDimensions(player, version);
    if (!this.isCurrent(version, player)) return null;

    player.on('play', () => {
      if (!this.isCurrent(version, player)) return;
      console.info('[TrainingFocus] Vimeo play event', {
        vId: details.vId, tracked: details.trackCompletion,
        tokenAvailable: !!this.playbackToken
      });
      void this.handlePlay(version, player);
    });

    player.on('pause', () => {
      if (!this.isCurrent(version, player) || this.internalPlaybackTransition) return;
      // Do not immediately disarm on pause. Browsers/Vimeo sometimes emit
      // pause BEFORE visibilitychange when a tab is switched.
      if (document.hidden && this.isProtectedPlaybackActive()) {
        void this.registerViolation(
          'You switched away from the training tab while the video was playing.'
        );
        return;
      }
      this.isPlaying = false;
      this.stopHeartbeat();
      this.lastObservedAt = 0;
      this.schedulePauseDisarm(version, player);
    });

    player.on('seeking', () => {
      if (this.isCurrent(version, player)) {
        // Freeze observations until the seek has been validated.
        if (!this.correctingSeek && !this.internalPlaybackTransition) {
          this.seeking = true;
          this.allowedSeekPosition = this.lastObservedPosition;
        }
      }
    });

    player.on('seeked', event => {
      if (this.isCurrent(version, player)) {
        void this.handleSeeked(event.seconds, version, player);
      }
    });

    player.on('timeupdate', event => {
      if (!this.isCurrent(version, player)) return;

      // Vimeo may continue to play after a new login while isPlaying is false.
      // A real advancing Vimeo position is an independent source of evidence.
      const advancing = Number.isFinite(event.seconds) &&
        event.seconds > this.lastVimeoProgressPosition + 0.05;
      this.lastVimeoProgressPosition = event.seconds;

      if (advancing && this.video()?.trackCompletion &&
          this.playbackToken && !this.completed() &&
          !this.playbackBlocked && !this.internalPlaybackTransition &&
          !this.seeking && !this.correctingSeek) {
        if (document.hidden) {
          void this.registerViolation(
            'You switched away from the training tab while the video was playing.'
          );
          return;
        }

        if (!this.isPlaying) {
          console.warn('[TrainingFocus] Vimeo advanced while local playing flag was false; restoring tracking.');
          this.isPlaying = true;
          this.armProtectedPlayback();
          this.startHeartbeat(version, player);
          this.startFocusValidation(version, player);
        }
        this.lastActivePlaybackAt = performance.now();
      }
      void this.handleTimeUpdate(event.seconds, version, player);
    });

    player.on('ended', () => {
      if (this.isCurrent(version, player)) {
        void this.handleEnded(version, player);
      }
    });

    return player;
  }


  private async configureVideoDimensions(
    player: Player,
    version: number
  ): Promise<void> {
    try {
      const [width, height] = await Promise.all([
        player.getVideoWidth(),
        player.getVideoHeight()
      ]);

      if (!this.isCurrent(version, player)) return;
      if (!Number.isFinite(width) || !Number.isFinite(height) ||
          width <= 0 || height <= 0) return;

      // CSS aspect-ratio preserves each Vimeo video's original shape.
      this.videoAspectRatio.set(`${width} / ${height}`);

      // Fit inside 820px (within the 900px content area), with preferred 520px height.
      // Example: 16:9 -> 820px; 3:4 -> 390px; 9:16 -> 293px.
      const preferredWidth = Math.round(520 * width / height);
      this.playerMaxWidth.set(Math.min(820, Math.max(1, preferredWidth)));
    } catch (error) {
      if (this.isCurrent(version, player)) {
        console.warn('Unable to read Vimeo video dimensions:', error);
      }
    }
  }

  /**
   * Establish the tracked playback session while the loading overlay is visible.
   * First user click then plays Vimeo normally, with no programmatic pause/resume.
   */
  private async preparePlaybackSession(
    details: SoftSkillsVideoDetails,
    version: number,
    player: Player
  ): Promise<void> {
    const duration = await player.getDuration();
    if (!this.isCurrent(version, player)) return;

    if (!Number.isFinite(duration) || duration <= 0) {
      throw new Error('Vimeo did not provide a valid video duration.');
    }

    const response = await firstValueFrom(
      this.service.startVideoPlayback(details.vId, duration)
    );
    if (!this.isCurrent(version, player)) return;

    if (!response.success || !response.data?.token) {
      throw new Error(response.message || 'Unable to prepare the playback session.');
    }

    this.playbackToken = response.data.token;
    this.lastObservedPosition = 0;
    this.lastVimeoProgressPosition = 0;
    this.lastObservedAt = 0;
    this.allowedSeekPosition = null;
    this.seeking = false;

    // No video time has elapsed yet, so the first click can run immediately.
    console.info('[TrainingFocus] Playback session ready; one click to play', {
      vId: details.vId
    });
  }

  private async handlePlay(version: number, player: Player): Promise<void> {
    const details = this.video();
    if (!this.isCurrent(version, player) || !details ||
        this.completed() || this.violationMessage() || this.playbackBlocked) return;

    if (this.sessionStarting || this.internalPlaybackTransition) return;
    this.errorMessage.set('');

    if (!details.trackCompletion) {
      this.isPlaying = true;
      return;
    }

    // The API session must be established in loadVideo(), before the loading
    // overlay disappears. Do not stop and restart Vimeo on the user's click.
    if (!this.playbackToken) {
      await this.stopPlaybackWithError(
        'Playback session is not ready. Reload the video and try again.',
        version,
        player
      );
      return;
    }

    this.sessionStarting = true;
    // Arm immediately so visibility changes during the first API heartbeat
    // are still treated as violations.
    this.isPlaying = true;
    this.armProtectedPlayback();
    this.lastActivePlaybackAt = performance.now();
    this.startFocusValidation(version, player);

    try {
      const position = await player.getCurrentTime();
      if (!this.isCurrent(version, player) || this.playbackBlocked) return;

      await this.sendHeartbeat(position, version);
      if (!this.isCurrent(version, player) || this.playbackBlocked) return;

      this.lastObservedPosition = position;
      this.lastObservedAt = performance.now();

      // The user may have paused while the heartbeat request was processing.
      if (await player.getPaused()) return;
      if (!this.isCurrent(version, player) || !this.isPlaying ||
          this.playbackBlocked) return;

      this.startHeartbeat(version, player);
    } catch (error) {
      if (this.isCurrent(version, player)) {
        await this.stopPlaybackWithError(this.getError(error), version, player);
      }
    } finally {
      if (this.isCurrent(version, player)) this.sessionStarting = false;
    }
  }

  private async handleTimeUpdate(
    position: number,
    version: number,
    player: Player
  ): Promise<void> {
    if (!this.isCurrent(version, player) || !this.video()?.trackCompletion ||
      !this.isPlaying || !this.playbackToken || this.correctingSeek ||
      this.seeking || this.internalPlaybackTransition ||
      this.completed() || this.violationMessage()) return;
    if (!Number.isFinite(position)) return;

    const now = performance.now();
    const elapsed = this.lastObservedAt > 0
      ? Math.max(0, (now - this.lastObservedAt) / 1000)
      : 0;
    const advancement = position - this.lastObservedPosition;

    // Detect a large discontinuity rather than normal progression.
    // 2 seconds tolerates Vimeo's less frequent timeupdate events.
    if (this.lastObservedAt > 0 && advancement > elapsed + 2) {
      await this.restorePosition(this.lastObservedPosition, version, player);
      return;
    }

    this.lastObservedPosition = position;
    this.lastObservedAt = now;
    // Refresh while Vimeo is actually advancing. This lets a visibilitychange
    // arriving just after Vimeo pause still detect long-running playback.
    this.lastActivePlaybackAt = now;
  }

  private async handleSeeked(
    position: number,
    version: number,
    player: Player
  ): Promise<void> {
    if (!this.isCurrent(version, player) || !this.video()?.trackCompletion ||
      this.correctingSeek || this.internalPlaybackTransition ||
      this.completed() || this.violationMessage()) {
      this.seeking = false;
      return;
    }
    this.seeking = false;

    const allowed = this.allowedSeekPosition ?? this.lastObservedPosition;
    this.allowedSeekPosition = null;
    if (position > allowed + 1) {
      await this.restorePosition(allowed, version, player);
      return;
    }

    // Backward seeking is permitted; the server still validates progression.
    this.lastObservedPosition = position;
    this.lastObservedAt = performance.now();
  }

  private async restorePosition(
    target: number,
    version: number,
    player: Player
  ): Promise<void> {
    if (!this.isCurrent(version, player) || this.correctingSeek) return;
    this.correctingSeek = true;
    try {
      await player.setCurrentTime(Math.max(0, target));
      if (this.isCurrent(version, player)) {
        this.lastObservedPosition = Math.max(0, target);
        this.lastObservedAt = performance.now();
        this.allowedSeekPosition = null;
        this.seeking = false;
      }
    } catch (error) {
      await this.stopPlaybackWithError(
        `Unable to restore playback position: ${this.getError(error)}`,
        version,
        player
      );
    } finally {
      if (this.isCurrent(version, player)) this.correctingSeek = false;
    }
  }

  private startHeartbeat(version: number, player: Player): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      void this.runHeartbeat(version, player);
    }, 5000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private async runHeartbeat(version: number, player: Player): Promise<void> {
    if (!this.isCurrent(version, player) || !this.isPlaying ||
      !this.playbackToken || this.violationMessage() ||
      this.playbackBlocked || this.seeking) return;

    // Skip this timer tick if an API heartbeat is still in flight.
    if (this.pendingHeartbeat?.version === version &&
      this.pendingHeartbeat.token === this.playbackToken) return;

    try {
      const position = await player.getCurrentTime();
      if (!this.isCurrent(version, player)) return;
      await this.sendHeartbeat(position, version);
    } catch (error) {
      await this.stopPlaybackWithError(this.getError(error), version, player);
    }
  }

  private async sendHeartbeat(position: number, version: number): Promise<void> {
    const details = this.video();
    const token = this.playbackToken;
    if (!this.isCurrent(version) || !details || !token) return;

    const pending = this.pendingHeartbeat;
    if (pending && pending.version === version && pending.token === token) {
      // Wait for the prior request, then send THIS position. This matters
      // for the final heartbeat when the Vimeo 'ended' event fires.
      await pending.task;
      if (!this.isCurrent(version) || this.playbackToken !== token) return;
    }

    const task = (async () => {
      const response = await firstValueFrom(
        this.service.updateVideoPlayback({
          vId: details.vId,
          token,
          currentTime: position
        })
      );
      if (!this.isCurrent(version) || this.playbackToken !== token) return;
      if (!response.success || !response.data?.isValid) {
        throw new Error(response.message || response.data?.message ||
          'The server rejected this playback heartbeat.');
      }
    })();

    const item = { version, token, task };
    this.pendingHeartbeat = item;
    try {
      await task;
    } finally {
      if (this.pendingHeartbeat === item) this.pendingHeartbeat = null;
    }
  }

  private async handleEnded(version: number, player: Player): Promise<void> {
    if (!this.isCurrent(version, player)) return;
    this.isPlaying = false;
    this.disarmProtectedPlayback();
    this.stopHeartbeat();
    this.stopFocusValidation();

    const details = this.video();
    const token = this.playbackToken;
    if (!details?.trackCompletion || !token || this.completed() ||
      this.saving() || this.violationMessage()) return;

    this.saving.set(true);
    try {
      const position = await player.getCurrentTime();
      if (!this.isCurrent(version, player)) return;

      // Guarantees the terminal position is submitted, not merely the
      // last 5-second timer position.
      await this.sendHeartbeat(position, version);
      if (!this.isCurrent(version, player) || this.playbackToken !== token) return;

      const response = await firstValueFrom(
        this.service.completeVideoPlayback({ vId: details.vId, token })
      );
      if (!this.isCurrent(version, player)) return;
      if (!response.success) {
        throw new Error(response.message || 'Video completion was rejected.');
      }

      this.completed.set(true);
      if (response.data) this.progress.set(response.data);
      this.playbackToken = null;
      this.errorMessage.set('');
    } catch (error) {
      if (this.isCurrent(version, player)) {
        console.error('Video completion failed:', error);
        this.errorMessage.set(this.getError(error));
      }
    } finally {
      if (this.isCurrent(version, player)) this.saving.set(false);
    }
  }

  private async loadProgress(version: number): Promise<void> {
    try {
      const response = await firstValueFrom(this.service.getVideoProgress());
      if (this.isCurrent(version) && response.success && response.data) {
        this.progress.set(response.data);
      }
    } catch (error) {
      if (this.isCurrent(version)) {
        console.warn('Training progress could not be loaded:', this.getError(error));
      }
    }
  }

  /**
   * Download the authenticated employee's certificate only when eligible.
   * The server independently verifies completion and employee identity.
   */
  async downloadCertificate(): Promise<void> {
    if (this.downloadingCertificate() || this.destroyed) return;

    const status = this.progress();
    if (!status?.certificateEligible ||
        status.requiredCount <= 0 ||
        status.completedCount !== status.requiredCount) {
      this.certificateErrorMessage.set(
        'Complete all required training videos before downloading your certificate.'
      );
      return;
    }

    const version = this.version;
    this.certificateErrorMessage.set('');
    this.downloadingCertificate.set(true);

    try {
      const pdfBlob = await firstValueFrom(
        this.service.downloadVideoCertificate()
      );
      if (!this.isCurrent(version)) return;

      if (!pdfBlob.size) {
        throw new Error('The certificate PDF returned by the server is empty.');
      }

      const blobUrl = URL.createObjectURL(pdfBlob);
      try {
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = 'States_Pronunciation_Certificate.pdf';
        document.body.appendChild(link);
        try {
          link.click();
        } finally {
          link.remove();
        }
      } finally {
        // Give the browser time to initiate its download before releasing the URL.
        setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
      }
    } catch (error: unknown) {
      if (!this.isCurrent(version)) return;
      console.error('Certificate download failed:', error);
      this.certificateErrorMessage.set(await this.getCertificateError(error));
    } finally {
      if (this.isCurrent(version)) {
        this.downloadingCertificate.set(false);
      }
    }
  }

  /** HttpClient blob responses also deliver JSON API errors as Blobs. */
  private async getCertificateError(error: unknown): Promise<string> {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 401) return 'Please sign in again to download your certificate.';
      if (error.status === 403) return 'You do not have permission to download this certificate.';
      if (error.status === 409) return 'Complete all required videos before downloading your certificate.';

      let message: unknown;
      if (error.error instanceof Blob) {
        try {
          const body: unknown = JSON.parse(await error.error.text());
          if (body && typeof body === 'object' && 'message' in body) {
            message = (body as { message?: unknown }).message;
          }
        } catch {
          // Non-JSON error response: use the fallback below.
        }
      } else {
        message = error.error?.message;
      }
      if (typeof message === 'string' && message.trim()) return message;
      return `Certificate download failed (HTTP ${error.status}).`;
    }
    return error instanceof Error ? error.message : 'Unable to download the certificate.';
  }

  // Focus/visibility events are independent of the heartbeat timer.
  // A guarded playback remains armed until the user pauses or video ends.
  private isProtectedPlaybackActive(): boolean {
    return !!this.video()?.trackCompletion &&
      !!this.playbackToken &&
      !this.completed() &&
      !this.violationMessage() &&
      !this.playbackBlocked &&
      (this.protectedPlaybackArmed || this.isPlaying);
  }

  private armProtectedPlayback(): void {
    if (this.pauseDisarmTimer !== null) {
      clearTimeout(this.pauseDisarmTimer);
      this.pauseDisarmTimer = null;
    }
    this.protectedPlaybackArmed = true;
    console.info('[TrainingFocus] Monitoring armed', { vId: this.vId });
  }

  private disarmProtectedPlayback(): void {
    if (this.pauseDisarmTimer !== null) {
      clearTimeout(this.pauseDisarmTimer);
      this.pauseDisarmTimer = null;
    }
    this.protectedPlaybackArmed = false;
    this.blurPending = false;
  }

  private schedulePauseDisarm(version: number, player: Player): void {
    if (this.pauseDisarmTimer !== null) clearTimeout(this.pauseDisarmTimer);
    this.pauseDisarmTimer = setTimeout(() => {
      this.pauseDisarmTimer = null;
      if (!this.isCurrent(version, player) || !this.protectedPlaybackArmed) return;
      if (document.hidden) {
        void this.registerViolation(
          'You switched away from the training tab while the video was playing.'
        );
        return;
      }
      this.disarmProtectedPlayback();
      this.stopFocusValidation();
      console.info('[TrainingFocus] Monitoring disarmed: paused');
    }, 750);
  }

  private readonly onVisibilityChange = (): void => {
    const hidden = document.hidden;
    const player = this.player;
    const version = this.version;
    const details = this.video();
    const active = this.isProtectedPlaybackActive();

    console.info('[TrainingFocus] visibilitychange', {
      hidden, vId: details?.vId,
      trackCompletion: details?.trackCompletion,
      token: !!this.playbackToken,
      isPlaying: this.isPlaying,
      armed: this.protectedPlaybackArmed,
      active
    });

    if (!details?.trackCompletion || !player ||
        this.completed() || this.playbackBlocked || this.violationMessage()) return;

    if (hidden) {
      this.wasHiddenDuringPlayback = active;
      if (active) {
        void this.registerViolation(
          'You switched away from the training tab while the video was playing.'
        );
        return;
      }

      // Fallback: inspect Vimeo itself. This addresses stale local state after
      // login/re-initialization without penalizing an actually paused video.
      void player.getPaused().then(paused => {
        if (this.isCurrent(version, player) && !paused &&
            this.video()?.trackCompletion && !this.violationMessage() &&
            !this.completed() && !this.playbackBlocked) {
          console.warn('[TrainingFocus] Vimeo is playing in hidden tab while local state is inactive.');
          void this.registerViolation(
            'You switched away from the training tab while the video was playing.'
          );
        }
      }).catch(error => console.warn('[TrainingFocus] Unable to check Vimeo pause state:', error));
      return;
    }

    // When the hidden-tab callback was delayed/throttled, check again on return.
    if (this.wasHiddenDuringPlayback && !this.violationMessage()) {
      void this.registerViolation(
        'You switched away from the training tab while the video was playing.'
      );
    }
    this.wasHiddenDuringPlayback = false;
  };

  private readonly onPlayerPointerDown = (): void => {
    this.lastPlayerPointerDownAt = performance.now();
  };

  private readonly onWindowBlur = (): void => {
    console.info('[TrainingFocus] window.blur', {
      hidden: document.hidden,
      armed: this.protectedPlaybackArmed,
      activeElement: document.activeElement?.tagName
    });
    if (!this.isProtectedPlaybackActive()) return;
    if (document.hidden) {
      void this.registerViolation(
        'You switched away from the training tab while the video was playing.'
      );
      return;
    }
    // Clicking into the Vimeo iframe also blurs the host window.
    // Suppress only the blur directly following a pointer interaction.
    if (performance.now() - this.lastPlayerPointerDownAt < 850) return;
    this.blurPending = true;
    this.focusLostAt = performance.now();
    this.scheduleFocusRecheck();
  };

  private readonly onWindowFocus = (): void => {
    // Check before resetting: browsers may throttle timers while backgrounded.
    if (this.blurPending && this.isProtectedPlaybackActive() &&
        performance.now() - this.focusLostAt >= 350) {
      void this.registerViolation(
        'You moved outside the training browser while the video was playing.'
      );
    }
    this.blurPending = false;
    this.focusLostAt = 0;
    this.clearFocusRecheck();
  };

  private addFocusListeners(): void {
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('focus', this.onWindowFocus);
    console.info('[TrainingFocus] Browser listeners attached');
  }

  private removeFocusListeners(): void {
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('focus', this.onWindowFocus);
    this.stopFocusValidation();
    this.playerHost?.nativeElement.removeEventListener('pointerdown', this.onPlayerPointerDown, true);
  }

  private startFocusValidation(version: number, player: Player): void {
    this.stopFocusValidation();
    this.focusTimer = setInterval(() => {
      if (this.isCurrent(version, player)) this.checkFocusViolation();
    }, 250);
    this.checkFocusViolation();
  }

  private stopFocusValidation(): void {
    if (this.focusTimer !== null) {
      clearInterval(this.focusTimer);
      this.focusTimer = null;
    }
    this.clearFocusRecheck();
    this.focusLostAt = 0;
    this.blurPending = false;
  }

  private clearFocusRecheck(): void {
    if (this.focusCheckTimeout !== null) {
      clearTimeout(this.focusCheckTimeout);
      this.focusCheckTimeout = null;
    }
  }

  private scheduleFocusRecheck(): void {
    this.clearFocusRecheck();
    this.focusCheckTimeout = setTimeout(() => {
      this.focusCheckTimeout = null;
      this.checkFocusViolation();
    }, 450);
  }

  private checkFocusViolation(): void {
    if (!this.isProtectedPlaybackActive()) return;
    if (document.hidden) {
      void this.registerViolation(
        'You switched away from the training tab while the video was playing.'
      );
      return;
    }
    // Never infer a violation solely from document.hasFocus() = false:
    // an embedded Vimeo iframe can legitimately own focus.
    if (!this.blurPending) return;
    if (document.hasFocus()) {
      this.blurPending = false;
      return;
    }
    if (performance.now() - this.focusLostAt >= 350) {
      console.info('[TrainingFocus] External window focus loss');
      void this.registerViolation(
        'You moved outside the training browser while the video was playing.'
      );
    }
  }

  /** Keep the video blocked until the app's logout flow is completed. */
  acknowledgeViolation(): void {
    if (!this.violationMessage() || this.violationAcknowledged) return;
    this.violationAcknowledged = true;
    // Navigation is not token revocation. Wire your existing logout service
    // here if the application must revoke the current refresh token.
    window.location.assign('/login');
  }

  private async registerViolation(message: string): Promise<void> {
    const details = this.video();
    const token = this.playbackToken;
    const player = this.player;
    const version = this.version;

    if (!details?.trackCompletion || !player ||
      this.violationMessage() || this.completed()) return;

    console.warn('[TrainingFocus] Violation detected:', message, { tokenAvailable: !!token });
    this.violationMessage.set(message);
    this.disarmProtectedPlayback();
    this.playbackBlocked = true;
    this.isPlaying = false;
    this.stopHeartbeat();
    this.stopFocusValidation();

    try {
      await player.pause();
    } catch {
      // The policy report must still be sent if pausing fails.
    }

    if (!token) {
      console.error('[TrainingFocus] No playback token. Vimeo was stopped, but the API violation cannot be recorded. Check playback/start.');
      return;
    }

    try {
      await firstValueFrom(
        this.service.reportVideoViolation({ vId: details.vId, token })
      );
    } catch (error) {
      if (this.isCurrent(version, player)) {
        console.error('Unable to report playback violation:', error);
      }
    }
  }

  private async stopPlaybackWithError(
    message: string,
    version: number,
    player: Player
  ): Promise<void> {
    if (!this.isCurrent(version, player)) return;
    this.isPlaying = false;
    this.disarmProtectedPlayback();
    this.playbackBlocked = true;
    this.stopHeartbeat();
    this.stopFocusValidation();
    this.errorMessage.set(message);
    try {
      await player.pause();
    } catch {
      // Display the original error even if Vimeo rejects pause().
    }
  }

  private async destroyPlayer(player: Player): Promise<void> {
    try {
      await player.destroy();
    } catch (error) {
      // Vimeo sometimes rejects destroy() during rapid route navigation.
      // Do not stop the next video from loading because of cleanup.
      console.debug('Previous Vimeo player cleanup:', error);
    }
  }

  private getError(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      console.error('Soft Skills video API request failed:', {
        status: error.status,
        url: error.url,
        response: error.error
      });
      const apiMessage: unknown = error.error?.message;
      if (error.status === 401) return 'Please sign in again to track the video.';
      if (error.status === 403) return 'You do not have permission for this training video.';
      if (error.status === 404) {
        return typeof apiMessage === 'string' && apiMessage.trim()
          ? apiMessage
          : 'Training video or playback session was not found.';
      }
      if (typeof apiMessage === 'string' && apiMessage.trim()) return apiMessage;
      return `Video API request failed (HTTP ${error.status}).`;
    }
    if (error instanceof Error) return error.message;
    console.error('Unexpected Vimeo/playback error:', error);
    return 'Unable to process video playback. Check browser console for details.';
  }
}
