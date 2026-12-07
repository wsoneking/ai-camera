/**
 * Game state machine:
 *
 *   show-target → countdown → shutter → score → reveal → show-target …
 *
 * A round shows a generated target pose in the side panel for a couple of
 * seconds (the "demo"), then a 3-second countdown while the user strikes it,
 * then an automatic shutter, a similarity score against the live skeleton,
 * and finally the photo + score are pinned to the background photo wall.
 */

import type { Landmark } from '../vision/poseTracker';
import { PoseTracker } from '../vision/poseTracker';
import { capturePhoto } from '../vision/capture';
import { randomPose } from '../game/poses';
import { scorePose, verdictFor } from '../game/scoring';
import { drawCartoon, drawSkeleton, fitSkeleton } from '../game/skeleton';
import { PhotoWall } from '../ui/photoWall';

type Phase = 'demo' | 'countdown' | 'shutter' | 'reveal';

const DEMO_SECONDS = 2.5;
const COUNTDOWN_SECONDS = 3;
const SHUTTER_PAUSE = 0.45;

export class Game {
  private phase: Phase = 'demo';
  private phaseT = 0;
  private round = 1;
  private best = 0;
  private target: Landmark[] = [];
  private targetName = '';
  private paused = false;
  private pauseBtn: HTMLButtonElement;

  // DOM
  private video: HTMLVideoElement;
  private overlay: HTMLCanvasElement;
  private targetCanvas: HTMLCanvasElement;
  private photoCanvas: HTMLCanvasElement;
  private countdownEl: HTMLElement;
  private revealEl: HTMLElement;
  private flashEl: HTMLElement;
  private poseNameEl: HTMLElement;
  private matchPctEl: HTMLElement;
  private poseHintEl: HTMLElement;
  private hudRound: HTMLElement;
  private hudBest: HTMLElement;
  private scoreBig: HTMLElement;
  private verdictEl: HTMLElement;
  private againBtn: HTMLButtonElement;

  private wall: PhotoWall;
  private tracker: PoseTracker;
  private countdownDigit = -1;

  constructor(
    tracker: PoseTracker,
    wall: PhotoWall,
    els: {
      video: HTMLVideoElement;
      overlay: HTMLCanvasElement;
      targetCanvas: HTMLCanvasElement;
      photoCanvas: HTMLCanvasElement;
      countdown: HTMLElement;
      reveal: HTMLElement;
      flash: HTMLElement;
      poseName: HTMLElement;
      matchPct: HTMLElement;
      poseHint: HTMLElement;
      hudRound: HTMLElement;
      hudBest: HTMLElement;
      scoreBig: HTMLElement;
      verdict: HTMLElement;
      againBtn: HTMLButtonElement;
      pauseBtn: HTMLButtonElement;
    }
  ) {
    this.tracker = tracker;
    this.wall = wall;
    this.video = els.video;
    this.overlay = els.overlay;
    this.targetCanvas = els.targetCanvas;
    this.photoCanvas = els.photoCanvas;
    this.countdownEl = els.countdown;
    this.revealEl = els.reveal;
    this.flashEl = els.flash;
    this.poseNameEl = els.poseName;
    this.matchPctEl = els.matchPct;
    this.poseHintEl = els.poseHint;
    this.hudRound = els.hudRound;
    this.hudBest = els.hudBest;
    this.scoreBig = els.scoreBig;
    this.verdictEl = els.verdict;
    this.againBtn = els.againBtn;
    this.pauseBtn = els.pauseBtn;

    this.againBtn.addEventListener('click', () => {
      if (this.phase === 'reveal') this.nextRound();
    });

    this.pauseBtn.addEventListener('click', () => this.togglePause());
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && this.phase !== 'reveal') {
        e.preventDefault();
        this.togglePause();
      }
    });

    this.newRound();
  }

  /** Freezes / resumes the state machine. The camera keeps running. */
  togglePause(): void {
    this.paused = !this.paused;
    this.pauseBtn.setAttribute('aria-pressed', String(this.paused));
    this.pauseBtn.querySelector('.lbl')!.textContent = this.paused ? '继续' : '暂停';
    if (this.paused) {
      this.countdownEl.textContent = '已暂停';
      this.countdownEl.classList.add('show');
      this.countdownEl.classList.remove('tick');
    } else {
      this.countdownEl.classList.remove('show');
    }
  }

  private newRound(): void {
    const pose = randomPose();
    this.target = pose.landmarks;
    this.targetName = pose.name;
    this.phase = 'demo';
    this.phaseT = 0;
    this.countdownDigit = -1;
    this.poseNameEl.textContent = this.targetName;
    this.poseHintEl.textContent = '看好了，照着做！';
    this.matchPctEl.textContent = '0%';
    this.hudRound.textContent = `第 ${this.round} 轮`;
    this.hudBest.textContent = this.best ? `最佳 ${this.best}` : '最佳 —';
    this.revealEl.classList.remove('show');
    this.drawTarget();
  }

  private nextRound(): void {
    this.round += 1;
    this.newRound();
  }

  private drawTarget(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = this.targetCanvas.clientWidth || 212;
    const cssH = cssW * (4 / 3);
    this.targetCanvas.width = cssW * dpr;
    this.targetCanvas.height = cssH * dpr;
    const ctx = this.targetCanvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    drawCartoon(ctx, cssW, cssH, fitSkeleton(this.target, cssW, cssH));
  }

  /** Advances the state machine and draws overlays. dt in seconds. */
  update(dt: number): void {
    if (this.paused) return;
    this.phaseT += dt;
    const live = this.tracker.detect(this.video, performance.now());

    this.drawLiveOverlay(live.landmarks);

    switch (this.phase) {
      case 'demo':
        this.poseHintEl.textContent = '看好了，照着做！';
        if (this.phaseT >= DEMO_SECONDS) {
          this.phase = 'countdown';
          this.phaseT = 0;
          this.poseHintEl.textContent = '站上位置，保持姿势！';
        }
        break;

      case 'countdown': {
        const remaining = Math.ceil(COUNTDOWN_SECONDS - this.phaseT);
        if (remaining !== this.countdownDigit) {
          this.countdownDigit = remaining;
          this.setCountdown(remaining);
        }
        // Live match percentage while the user holds the pose.
        const result = scorePose(this.target, live.landmarks);
        this.matchPctEl.textContent = result ? `${result.score}%` : '0%';
        if (this.phaseT >= COUNTDOWN_SECONDS) {
          this.phase = 'shutter';
          this.phaseT = 0;
          this.setCountdown(0);
          this.fireShutter();
        }
        break;
      }

      case 'shutter':
        if (this.phaseT >= SHUTTER_PAUSE) {
          this.finishRound(live.landmarks);
        }
        break;

      case 'reveal':
        break;
    }
  }

  private setCountdown(n: number): void {
    if (n <= 0) {
      this.countdownEl.classList.remove('show');
      return;
    }
    this.countdownEl.textContent = String(n);
    this.countdownEl.classList.add('show');
    // Restart the tick animation.
    this.countdownEl.classList.remove('tick');
    void this.countdownEl.offsetWidth;
    this.countdownEl.classList.add('tick');
  }

  private fireShutter(): void {
    this.flashEl.classList.remove('fire');
    void this.flashEl.offsetWidth;
    this.flashEl.classList.add('fire');
  }

  private drawLiveOverlay(landmarks: Landmark[] | null): void {
    const panel = this.overlay.parentElement;
    if (!panel) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = panel.clientWidth;
    const cssH = panel.clientHeight;
    if (this.overlay.width !== cssW * dpr || this.overlay.height !== cssH * dpr) {
      this.overlay.width = cssW * dpr;
      this.overlay.height = cssH * dpr;
    }
    const ctx = this.overlay.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    if (landmarks) {
      drawSkeleton(ctx, cssW, cssH, landmarks);
    }
  }

  private finishRound(live: Landmark[] | null): void {
    const photo = capturePhoto(this.video, 512);
    const result = scorePose(this.target, live);
    const score = result?.score ?? 0;
    this.best = Math.max(this.best, score);

    if (photo) {
      this.wall.pin(photo, this.targetName, score, verdictFor(score));
      // Show the same photo in the reveal card.
      const ctx = this.photoCanvas.getContext('2d');
      if (ctx) {
        this.photoCanvas.width = photo.width;
        this.photoCanvas.height = photo.height;
        ctx.drawImage(photo, 0, 0);
      }
    }

    this.scoreBig.textContent = String(score);
    this.verdictEl.textContent = result
      ? verdictFor(score)
      : '没检测到你的身影，这轮 0 分…';

    this.phase = 'reveal';
    this.revealEl.classList.add('show');
  }
}
