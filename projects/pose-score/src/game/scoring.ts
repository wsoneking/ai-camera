/**
 * Similarity scoring between the user's live skeleton and the target pose.
 *
 * The comparison is normalised for scale, position and aspect: both skeletons
 * are centred and rescaled so their bounding boxes match, then every scored
 * landmark pair contributes an angular error, and the angles are mapped to a
 * 0–100 score. That way the user can stand wherever they like — what matters
 * is the shape of the pose, not where in the frame it lands.
 */

import type { Landmark } from '../vision/poseTracker';
import { BODY_LM } from '../vision/poseTracker';

/** Angles (radians) at which the per-point score is still a pass/fail. */
const LENIENT = 0.6;
const STRICT = 0.12;

interface Normalised {
  /** Points in a unit-ish space, centred on the bounding-box centre. */
  points: Landmark[];
}

function normalise(points: Landmark[]): Normalised {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const i of BODY_LM) {
    const p = points[i];
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const w = maxX - minX || 1e-6;
  const h = maxY - minY || 1e-6;
  // Normalise by the average extent so a wide and a tall pose both map to a
  // comparable scale without distorting the pose's own aspect too much.
  const scale = (w + h) / 2;
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  const out: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0 }));
  for (const i of BODY_LM) {
    const p = points[i];
    out[i] = { x: (p.x - cx) / scale, y: (p.y - cy) / scale, z: p.z };
  }
  return { points: out };
}

/** Per-point similarity in [0,1] from the angle between two limb vectors. */
function pointScore(a: Landmark, b: Landmark): number {
  // Compare the direction from the body centre (landmark 0, the nose) out to
  // each point: angle error is robust to small offsets and pure translation.
  const ua = Math.atan2(a.y, a.x);
  const ub = Math.atan2(b.y, b.x);
  let d = Math.abs(ua - ub);
  if (d > Math.PI) d = 2 * Math.PI - d;
  // Also compare the distance from the centre, which catches e.g. an arm
  // folded in that still points the same way.
  const ra = Math.hypot(a.x, a.y);
  const rb = Math.hypot(b.x, b.y);
  const radial = Math.min(ra, rb) / (Math.max(ra, rb) || 1e-6);

  const angleScore = clamp01(1 - d / LENIENT);
  const radialScore = clamp01(radial);
  return 0.7 * angleScore + 0.3 * radialScore;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

export interface ScoreResult {
  /** 0–100 overall score. */
  score: number;
  /** Per-landmark similarity, indexed like BODY_LM. */
  perPoint: number[];
}

/**
 * Scores the user's live skeleton against the target. Returns null when the
 * user is not detected, so the caller can keep waiting.
 */
export function scorePose(
  target: Landmark[],
  user: Landmark[] | null
): ScoreResult | null {
  if (!user) return null;

  const t = normalise(target);
  const u = normalise(user);

  const perPoint = BODY_LM.map((i) => pointScore(u.points[i], t.points[i]));
  const mean = perPoint.reduce((a, b) => a + b, 0) / perPoint.length;

  // Sharpen: a pose has to be genuinely close to earn a high score.
  const sharpened = Math.pow(mean, 1.35);
  // Map through the strict/lenient band so mediocre poses land in the 40s–60s
  // and only clean mimics push into the 80s+.
  const score = Math.round(clamp01((mean - STRICT / LENIENT) / (1 - STRICT / LENIENT)) * 60 + sharpened * 40);

  return { score: Math.max(0, Math.min(100, score)), perPoint };
}

export function verdictFor(score: number): string {
  if (score >= 90) return '完美模仿！';
  if (score >= 75) return '非常像！';
  if (score >= 55) return '有模有样';
  if (score >= 35) return '差点意思';
  return '这是在干嘛？';
}
