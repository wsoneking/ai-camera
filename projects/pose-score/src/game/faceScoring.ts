/**
 * Scores the user's live facial blendshapes against an expression target.
 * Both vectors live in the same ARKit blendshape space, so scoring is a
 * per-category distance over the categories the expression actually uses.
 */

import type { Blendshape } from '../vision/faceTracker';
import type { ExpressionTarget } from './expressions';

export interface FaceScoreResult {
  score: number;
}

export function scoreExpression(
  target: ExpressionTarget,
  live: Blendshape[] | null
): FaceScoreResult | null {
  if (!live) return null;

  const liveMap = new Map(live.map((b) => [b.categoryName, b.score]));
  const names = Object.keys(target.targets);

  let sum = 0;
  for (const name of names) {
    const want = target.targets[name];
    const got = liveMap.get(name) ?? 0;
    sum += 1 - Math.min(1, Math.abs(want - got));
  }
  const mean = sum / names.length;

  // Sharpen like the body-pose scorer: only clean mimics reach the 80s+.
  const sharpened = Math.pow(mean, 1.3);
  const score = Math.round(Math.max(0, Math.min(1, mean * 0.55 + sharpened * 0.45)) * 100);
  return { score };
}
