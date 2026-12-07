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
