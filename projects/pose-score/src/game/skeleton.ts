/**
 * Canvas drawing for skeletons: the target pose in the side panel and the
 * user's live skeleton over the camera preview.
 */

import type { Landmark } from '../vision/poseTracker';
import { POSE_BONES } from '../vision/poseTracker';

const JOINT_COLOR = '#7ce7c1';
const BONE_COLOR = 'rgba(124, 231, 193, 0.75)';
const GHOST_COLOR = 'rgba(255, 255, 255, 0.18)';

/**
 * Draws a skeleton into a canvas context. `landmarks` are normalised (0–1);
 * `ghost` draws a dimmed copy first, used to show the user where they stand
 * relative to the target.
 */
export function drawSkeleton(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  landmarks: Landmark[],
  options: { ghost?: boolean; color?: string } = {}
): void {
  const { ghost = false, color } = options;
  const px = (p: Landmark) => ({ x: p.x * width, y: p.y * height });

  ctx.lineWidth = ghost ? 2 : 3;
  ctx.lineCap = 'round';
  ctx.strokeStyle = ghost ? GHOST_COLOR : (color ?? BONE_COLOR);

  for (const [a, b] of POSE_BONES) {
    const pa = px(landmarks[a]);
    const pb = px(landmarks[b]);
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
  }

  ctx.fillStyle = ghost ? GHOST_COLOR : (color ?? JOINT_COLOR);
  for (let i = 0; i < landmarks.length; i++) {
    const p = px(landmarks[i]);
    ctx.beginPath();
    ctx.arc(p.x, p.y, ghost ? 2.5 : 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Draws a cute cartoon character whose body follows the skeleton: rounded
 * capsule limbs, a blob torso and a head with a face, all sized from the
 * shoulder width so the proportions adapt to the pose. Drawn on top of (or
 * instead of) the thin stick figure — the stick joints still poke through as
 * small dots so the pose stays readable.
 */
export function drawCartoon(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  landmarks: Landmark[]
): void {
  const P = (i: number) => ({ x: landmarks[i].x * width, y: landmarks[i].y * height });
  const lSh = P(11);
  const rSh = P(12);
  const lHip = P(23);
  const rHip = P(24);
  const nose = P(0);

  const shoulderW = Math.max(Math.hypot(rSh.x - lSh.x, rSh.y - lSh.y), 12);
  const limbW = shoulderW * 0.42;
  const headR = shoulderW * 0.62;
  const head = { x: nose.x, y: nose.y - headR * 0.3 };

  const BODY = '#7ce7c1';
  const OUTLINE = 'rgba(6, 35, 27, 0.9)';
  const SKIN = '#ffe8cf';

  const path = (pts: Array<{ x: number; y: number }>, w: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  };

  // Dark outline pass first, colour on top, so every limb reads as a capsule.
  for (const pass of [OUTLINE, BODY] as const) {
    const w = pass === OUTLINE ? limbW + 5 : limbW;
    // Legs
    path([lHip, P(25), P(27)], w, pass);
    path([rHip, P(26), P(28)], w, pass);
    // Arms
    path([lSh, P(13), P(15)], w, pass);
    path([rSh, P(14), P(16)], w, pass);
    // Torso: shoulders down to hips as one filled blob.
    ctx.fillStyle = pass;
    ctx.beginPath();
    ctx.moveTo(lSh.x, lSh.y);
    ctx.lineTo(rSh.x, rSh.y);
    ctx.lineTo(rHip.x, rHip.y);
    ctx.lineTo(lHip.x, lHip.y);
    ctx.closePath();
    ctx.fill();
  }

  // Head.
  ctx.fillStyle = SKIN;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(head.x, head.y, headR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Face: eyes + smile, oriented by the ear line so a tilted head still reads.
  const lEar = P(7);
  const rEar = P(8);
  const eyeDX = (rEar.x - lEar.x) * 0.22;
  const eyeY = head.y - headR * 0.12;
  ctx.fillStyle = '#20242e';
  ctx.beginPath();
  ctx.arc(head.x - eyeDX, eyeY, headR * 0.09, 0, Math.PI * 2);
  ctx.arc(head.x + eyeDX, eyeY, headR * 0.09, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#20242e';
  ctx.lineWidth = Math.max(2, headR * 0.08);
  ctx.beginPath();
  ctx.arc(head.x, head.y + headR * 0.15, headR * 0.35, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  // Joint dots keep the exact pose readable through the cartoon.
  ctx.fillStyle = 'rgba(6, 35, 27, 0.55)';
  for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
    const p = P(i);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Lays a skeleton out inside a fixed panel with letterboxing, so the pose is
 * always fully visible regardless of the panel's aspect.
 */
export function fitSkeleton(
  landmarks: Landmark[],
  panelW: number,
  panelH: number
): Landmark[] {
  // The generated poses live in a 4:3-ish region (x ~0.3–0.7, y ~0.15–0.9);
  // scale that region into the panel while preserving its proportions.
  const region = { minX: 0.28, maxX: 0.72, minY: 0.08, maxY: 0.95 };
  const rw = region.maxX - region.minX;
  const rh = region.maxY - region.minY;
  const pad = 0.9;
  const scale = Math.min((panelW * pad) / rw, (panelH * pad) / rh);
  const ox = (panelW - rw * scale) / 2 - region.minX * scale;
  const oy = (panelH - rh * scale) / 2 - region.minY * scale;

  return landmarks.map((p) => ({
    x: (p.x * scale + ox) / panelW,
    y: (p.y * scale + oy) / panelH,
    z: p.z,
  }));
}
