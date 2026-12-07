import { PoseTracker } from './vision/poseTracker';
import { cameraErrorMessage, startCamera } from './vision/camera';
import { PhotoWall } from './ui/photoWall';
import { Game } from './app/game';

const stage = document.getElementById('stage') as HTMLCanvasElement;
const video = document.getElementById('cam') as HTMLVideoElement;
const camPanel = document.getElementById('cam-panel')!;
const camOverlay = document.getElementById('cam-overlay') as HTMLCanvasElement;
const panel = document.getElementById('panel')!;
const hud = document.getElementById('hud')!;
const gate = document.getElementById('gate')!;
const gateBtn = document.getElementById('gate-btn') as HTMLButtonElement;
const gateError = document.getElementById('gate-error')!;

const wall = new PhotoWall(stage);
const tracker = new PoseTracker();
let game: Game | null = null;

let running = false;
let lastTime = performance.now();

function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min((now - lastTime) / 1000, 1 / 20);
  lastTime = now;
  wall.render(dt);
  if (running && game) game.update(dt);
}

requestAnimationFrame(frame);

async function boot(): Promise<void> {
  gateBtn.disabled = true;
  gateBtn.textContent = '正在启动…';
  gateError.textContent = '';

  try {
    await startCamera(video);

    gateBtn.textContent = '正在加载姿态模型…';
    await tracker.init();

    // Match the preview box to the real camera aspect so `object-fit: cover`
    // crops nothing and the skeleton overlay lines up exactly.
    camPanel.style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;

    game = new Game(tracker, wall, {
      video,
      overlay: camOverlay,
      targetCanvas: document.getElementById('target-canvas') as HTMLCanvasElement,
      photoCanvas: document.getElementById('photo-canvas') as HTMLCanvasElement,
      countdown: document.getElementById('countdown')!,
      reveal: document.getElementById('reveal')!,
      flash: document.getElementById('flash')!,
      poseName: document.getElementById('pose-name')!,
      matchPct: document.getElementById('match-pct')!,
      poseHint: document.getElementById('pose-hint')!,
      hudRound: document.getElementById('hud-round')!,
      hudBest: document.getElementById('hud-best')!,
      scoreBig: document.getElementById('score-big')!,
      verdict: document.getElementById('verdict')!,
      againBtn: document.getElementById('again-btn') as HTMLButtonElement,
      pauseBtn: document.getElementById('pause-btn') as HTMLButtonElement,
    });

    running = true;
    gate.classList.add('hide');
    camPanel.classList.add('ready');
    panel.classList.add('ready');
    hud.classList.add('ready');
    document.body.classList.add('ready');
  } catch (err) {
    console.error(err);
    gateError.textContent = cameraErrorMessage(err);
    gateBtn.disabled = false;
    gateBtn.textContent = '重试';
  }
}

gateBtn.addEventListener('click', boot);
