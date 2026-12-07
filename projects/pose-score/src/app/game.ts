/**
 * Game state machine, shared by two modes:
 *
 *   body  — mimic a generated full-body pose (skeleton similarity)
 *   face  — mimic a generated facial expression (blendshape similarity)
 *
 * Both run the same loop: show-target → countdown → shutter → score →
 * reveal → show-target … The photo + score are pinned to the background
 * photo wall after every round.
 */

import type { Landmark } from '../vision/poseTracker';
import { PoseTracker } from '../vision/poseTracker';
import { FaceTracker } from '../vision/faceTracker';
import { capturePhoto } from '../vision/capture';
import { randomPose } from '../game/poses';
import { scorePose, verdictFor } from '../game/scoring';
import { drawCartoon, drawSkeleton, fitSkeleton } from '../game/skeleton';
import { randomExpression, drawCartoonFace, type ExpressionTarget } from '../game/expressions';
import { scoreExpression } from '../game/faceScoring';
import { PhotoWall } from '../ui/photoWall';

export type Mode = 'body' | 'face';

type Phase = 'demo' | 'countdown' | 'shutter' | 'reveal';

const DEMO_SECONDS = 2.5;
const COUNTDOWN_SECONDS = 3;
const SHUTTER_PAUSE = 0.45;

export interface GameEls {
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

export class Game {
  private phase: Phase = 'demo';
  private phaseT = 0;
  private round = 1;
  private best = 0;
  private paused = false;
  private mode: Mode = 'body';

  // Body mode
  private target: Landmark[] = [];
  // Face mode
  private expression: ExpressionTarget | null = null;

  private targetName = '';

  // DOM
  private els: GameEls;
  private wall: PhotoWall;
  private poseTracker: PoseTracker;
  private faceTracker: FaceTracker;
  private countdownDigit = -1;

  constructor(
    poseTracker: PoseTracker,
    faceTracker: FaceTracker,
    wall: PhotoWall,
    els: GameEls
  ) {
    this.poseTracker = poseTracker;
    this.faceTracker = faceTracker;
    this.wall = wall;
    this.els = els;

    els.againBtn.addEventListener('click', () => {
      if (this.phase === 'reveal') this.nextRound();
    });

    els.pauseBtn.addEventListener('click', () => this.togglePause());
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && this.phase !== 'reveal') {
        e.preventDefault();
        this.togglePause();
      }
    });

    this.newRound();
  }

  /** Switches mode and restarts the round counter for the new mode. */
  setMode(mode: Mode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.round = 1;
    this.best = 0;
    this.newRound();
  }

  /** Freezes / resumes the state machine. The camera keeps running. */
  togglePause(): void {
    this.paused = !this.paused;
    this.els.pauseBtn.setAttribute('aria-pressed', String(this.paused));
    this.els.pauseBtn.querySelector('.lbl')!.textContent = this.paused ? '继续' : '暂停';
    if (this.paused) {
      this.els.countdown.textContent = '已暂停';
      this.els.countdown.classList.add('show');
      this.els.countdown.classList.remove('tick');
    } else {
      this.els.countdown.classList.remove('show');
    }
  }

  private newRound(): void {
    this.phase = 'demo';
    this.phaseT = 0;
    this.countdownDigit = -1;

    if (this.mode === 'body') {
      const pose = randomPose();
      this.target = pose.landmarks;
      this.expression = null;
      this.targetName = pose.name;
    } else {
      this.expression = randomExpression();
      this.target = [];
      this.targetName = this.expression.name;
    }

    this.els.poseName.textContent = this.targetName;
    this.els.poseHint.textContent = '看好了，照着做！';
    this.els.matchPct.textContent = '0%';
    this.els.hudRound.textContent = `第 ${this.round} 轮`;
    this.els.hudBest.textContent = this.best ? `最佳 ${this.best}` : '最佳 —';
    this.els.reveal.classList.remove('show');
    this.drawTarget();
  }

  private nextRound(): void {
    this.round += 1;
    this.newRound();
  }

  private drawTarget(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = this.els.targetCanvas.clientWidth || 212;
    const cssH = cssW * (4 / 3);
    this.els.targetCanvas.width = cssW * dpr;
    this.els.targetCanvas.height = cssH * dpr;
    const ctx = this.els.targetCanvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    if (this.mode === 'body') {
      drawCartoon(ctx, cssW, cssH, fitSkeleton(this.target, cssW, cssH));
    } else if (this.expression) {
      drawCartoonFace(ctx, cssW, cssH, this.expression.targets);
    }
  }

  /** Advances the state machine and draws overlays. dt in seconds. */
  update(dt: number): void {
    if (this.paused) return;
    this.phaseT += dt;

    const bodyFrame = this.poseTracker.detect(this.els.video, performance.now());
    const faceFrame = this.faceTracker.detect(this.els.video, performance.now());

    if (this.mode === 'body') {
      this.drawLiveOverlay(bodyFrame.landmarks);
    } else {
      this.drawLiveFaceOverlay(faceFrame.landmarks);
    }

    switch (this.phase) {
      case 'demo':
        this.els.poseHint.textContent = '看好了，照着做！';
        if (this.phaseT >= DEMO_SECONDS) {
          this.phase = 'countdown';
          this.phaseT = 0;
          this.els.poseHint.textContent =
            this.mode === 'body' ? '站上位置，保持姿势！' : '看着镜头，做出表情！';
        }
        break;

      case 'countdown': {
        const remaining = Math.ceil(COUNTDOWN_SECONDS - this.phaseT);
        if (remaining !== this.countdownDigit) {
          this.countdownDigit = remaining;
          this.setCountdown(remaining);
        }
        // Live match percentage while the user holds the target.
        this.els.matchPct.textContent = `${this.liveScore(bodyFrame.landmarks, faceFrame.blendshapes)}%`;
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
          this.finishRound(bodyFrame.landmarks, faceFrame.blendshapes);
        }
        break;

      case 'reveal':
        break;
    }
  }

  private liveScore(
    bodyLm: Landmark[] | null,
    faceBs: Array<{ categoryName: string; score: number }> | null
  ): number {
    if (this.mode === 'body') {
      return scorePose(this.target, bodyLm)?.score ?? 0;
    }
    return scoreExpression(this.expression!, faceBs)?.score ?? 0;
  }

  private setCountdown(n: number): void {
    if (n <= 0) {
      this.els.countdown.classList.remove('show');
      return;
    }
    this.els.countdown.textContent = String(n);
    this.els.countdown.classList.add('show');
    this.els.countdown.classList.remove('tick');
    void this.els.countdown.offsetWidth;
    this.els.countdown.classList.add('tick');
  }

  private fireShutter(): void {
    this.els.flash.classList.remove('fire');
    void this.els.flash.offsetWidth;
    this.els.flash.classList.add('fire');
  }

  private sizeOverlay(): CanvasRenderingContext2D | null {
    const panel = this.els.overlay.parentElement;
    if (!panel) return null;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = panel.clientWidth;
    const cssH = panel.clientHeight;
    if (this.els.overlay.width !== cssW * dpr || this.els.overlay.height !== cssH * dpr) {
      this.els.overlay.width = cssW * dpr;
      this.els.overlay.height = cssH * dpr;
    }
    const ctx = this.els.overlay.getContext('2d');
    if (!ctx) return null;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    return ctx;
  }

  private drawLiveOverlay(landmarks: Landmark[] | null): void {
    const ctx = this.sizeOverlay();
    if (!ctx) return;
    const panel = this.els.overlay.parentElement!;
    if (landmarks) {
      drawSkeleton(ctx, panel.clientWidth, panel.clientHeight, landmarks);
    }
  }

  /** Face mode overlay: dots on the detected face landmarks. */
  private drawLiveFaceOverlay(landmarks: Array<{ x: number; y: number; z: number }> | null): void {
    const ctx = this.sizeOverlay();
    if (!ctx) return;
    const panel = this.els.overlay.parentElement!;
    if (!landmarks) return;
    ctx.fillStyle = 'rgba(124, 231, 193, 0.8)';
    for (const p of landmarks) {
      ctx.beginPath();
      ctx.arc(p.x * panel.clientWidth, p.y * panel.clientHeight, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private finishRound(
    bodyLm: Landmark[] | null,
    faceBs: Array<{ categoryName: string; score: number }> | null
  ): void {
    const photo = capturePhoto(this.els.video, 512);
    const detected = this.mode === 'body' ? bodyLm !== null : faceBs !== null;
    const score = this.liveScore(bodyLm, faceBs);
    this.best = Math.max(this.best, score);

    if (photo) {
      this.wall.pin(photo, this.targetName, score, verdictFor(score));
      const ctx = this.els.photoCanvas.getContext('2d');
      if (ctx) {
        this.els.photoCanvas.width = photo.width;
        this.els.photoCanvas.height = photo.height;
        ctx.drawImage(photo, 0, 0);
      }
    }

    this.els.scoreBig.textContent = String(score);
    this.els.verdict.textContent = detected
      ? verdictFor(score)
      : this.mode === 'body'
        ? '没检测到你的身影，这轮 0 分…'
        : '没检测到你的脸，这轮 0 分…';

    this.phase = 'reveal';
    this.els.reveal.classList.add('show');
  }
}
