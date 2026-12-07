import { PoseTracker } from './vision/poseTracker';
import { FaceTracker } from './vision/faceTracker';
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
const modeBody = document.getElementById('mode-body') as HTMLButtonElement;
const modeFace = document.getElementById('mode-face') as HTMLButtonElement;

const wall = new PhotoWall(stage);
const poseTracker = new PoseTracker();
const faceTracker = new FaceTracker();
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

function syncModeTabs(mode: 'body' | 'face'): void {
  modeBody.setAttribute('aria-selected', String(mode === 'body'));
  modeFace.setAttribute('aria-selected', String(mode === 'face'));
}

modeBody.addEventListener('click', () => {
  syncModeTabs('body');
  game?.setMode('body');
});

modeFace.addEventListener('click', () => {
  syncModeTabs('face');
  game?.setMode('face');
});

async function boot(): Promise<void> {
  gateBtn.disabled = true;
  gateBtn.textContent = '正在启动…';
  gateError.textContent = '';

  try {
    await startCamera(video);

    gateBtn.textContent = '正在加载姿态模型…';
    await poseTracker.init();

    gateBtn.textContent = '正在加载人脸模型…';
    await faceTracker.init();

    // Match the preview box to the real camera aspect so `object-fit: cover`
    // crops nothing and the skeleton overlay lines up exactly.
    camPanel.style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;

    game = new Game(poseTracker, faceTracker, wall, {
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
