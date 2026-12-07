/**
 * The facial-expression library. An expression is defined as a set of
 * ARKit-style blendshape targets (the same 52 categories MediaPipe's
 * FaceLandmarker emits), so scoring is a direct comparison of the user's live
 * blendshape vector against the target vector.
 */

export interface ExpressionTarget {
  id: string;
  name: string;
  /** Blendshape scores to aim for; anything unspecified stays neutral. */
  targets: Record<string, number>;
}

export const EXPRESSIONS: ExpressionTarget[] = [
  {
    id: 'big-smile',
    name: '灿烂微笑',
    targets: { mouthSmileLeft: 0.9, mouthSmileRight: 0.9, cheeksSquintLeft: 0.4, cheeksSquintRight: 0.4 },
  },
  {
    id: 'surprise',
    name: '惊讶',
    targets: { jawOpen: 0.7, browInnerUp: 0.8, browOuterUpLeft: 0.7, browOuterUpRight: 0.7, eyeWideLeft: 0.7, eyeWideRight: 0.7 },
  },
  {
    id: 'angry',
    name: '生气',
    targets: { browDownLeft: 0.8, browDownRight: 0.8, noseSneerLeft: 0.5, noseSneerRight: 0.5, mouthPressLeft: 0.4, mouthPressRight: 0.4, eyeSquintLeft: 0.4, eyeSquintRight: 0.4 },
  },
  {
    id: 'kiss',
    name: '飞吻',
    targets: { mouthPucker: 0.9, browUpLeft: 0.3, browUpRight: 0.3 },
  },
  {
    id: 'wink',
    name: '眨眼',
    targets: { eyeBlinkLeft: 0.9, eyeSquintRight: 0.15, mouthSmileRight: 0.4 },
  },
  {
    id: 'sad',
    name: '委屈',
    targets: { browInnerUp: 0.8, mouthFrownLeft: 0.5, mouthFrownRight: 0.5, jawOpen: 0.15 },
  },
  {
    id: 'surprised-fun',
    name: '搞怪 O 型嘴',
    targets: { mouthPucker: 0.6, jawOpen: 0.5, eyeWideLeft: 0.5, eyeWideRight: 0.5, browOuterUpLeft: 0.5, browOuterUpRight: 0.5 },
  },
  {
    id: 'side-smirk',
    name: '坏笑',
    targets: { mouthSmileRight: 0.8, mouthDimpleRight: 0.5, eyeSquintRight: 0.4, browDownRight: 0.3 },
  },
  {
    id: 'focus',
    name: '认真脸',
    targets: { browDownLeft: 0.4, browDownRight: 0.4, mouthPressLeft: 0.5, mouthPressRight: 0.5, eyeSquintLeft: 0.2, eyeSquintRight: 0.2 },
  },
  {
    id: 'joy',
    name: '笑到眯眼',
    targets: { mouthSmileLeft: 0.8, mouthSmileRight: 0.8, eyeSquintLeft: 0.7, eyeSquintRight: 0.7, cheeksSquintLeft: 0.6, cheeksSquintRight: 0.6, jawOpen: 0.3 },
  },
];

export function randomExpression(): ExpressionTarget {
  return EXPRESSIONS[Math.floor(Math.random() * EXPRESSIONS.length)];
}

/**
 * Draws a cartoon face expressing `targets`. The face is stylised: a rounded
 * head, brows, eyes and a mouth whose shape is driven by the same blendshape
 * scores the game scores against, so what the user sees is literally the
 * target expression.
 */
export function drawCartoonFace(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  targets: Record<string, number>
): void {
  const t = (name: string) => targets[name] ?? 0;
  const cx = width / 2;
  const cy = height / 2;
  const r = Math.min(width, height) * 0.36;

  ctx.clearRect(0, 0, width, height);

  // Head.
  ctx.fillStyle = '#ffe8cf';
  ctx.strokeStyle = 'rgba(6, 35, 27, 0.9)';
  ctx.lineWidth = r * 0.06;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const eyeY = cy - r * 0.22;
  const eyeDX = r * 0.38;
  const blinkL = t('eyeBlinkLeft');
  const blinkR = t('eyeBlinkRight');
  const wideL = t('eyeWideLeft');
  const wideR = t('eyeWideRight');
  const squintL = Math.max(t('eyeSquintLeft'), t('cheeksSquintLeft') * 0.5);
  const squintR = Math.max(t('eyeSquintRight'), t('cheeksSquintRight') * 0.5);

  // Eyes: open amount from blink/wide/squint.
  const openL = Math.max(0.06, 1 - blinkL - squintL * 0.7 + wideL * 0.5);
  const openR = Math.max(0.06, 1 - blinkR - squintR * 0.7 + wideR * 0.5);
  for (const [side, open] of [
    [-1, openL],
    [1, openR],
  ] as const) {
    const ex = cx + side * eyeDX;
    ctx.fillStyle = '#20242e';
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, r * 0.11, r * 0.11 * open, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Brows: innerUp raises the inner ends, browDown lowers them.
  const browLift = t('browInnerUp') * r * 0.1 - (t('browDownLeft') + t('browDownRight')) * 0.5 * r * 0.08;
  const browOuter = (t('browOuterUpLeft') + t('browOuterUpRight')) * 0.5 * r * 0.08;
  ctx.strokeStyle = '#20242e';
  ctx.lineWidth = r * 0.055;
  ctx.lineCap = 'round';
  for (const side of [-1, 1] as const) {
    const ex = cx + side * eyeDX;
    ctx.beginPath();
    ctx.moveTo(ex - side * r * 0.16, eyeY - r * 0.2 - browOuter + browLift);
    ctx.lineTo(ex + side * r * 0.16, eyeY - r * 0.24 + browLift * 0.4);
    ctx.stroke();
  }

  // Mouth: driven by smile/frown/open/pucker/press.
  const mouthY = cy + r * 0.38;
  const smile = (t('mouthSmileLeft') + t('mouthSmileRight')) / 2;
  const frown = (t('mouthFrownLeft') + t('mouthFrownRight')) / 2;
  const open = t('jawOpen');
  const pucker = t('mouthPucker');
  const press = (t('mouthPressLeft') + t('mouthPressRight')) / 2;
  const mw = r * (0.42 - pucker * 0.24);

  ctx.strokeStyle = '#20242e';
  ctx.lineWidth = r * 0.06;
  if (open > 0.25 && pucker < 0.4) {
    // Open mouth: filled ellipse.
    ctx.fillStyle = '#7c3a3a';
    ctx.beginPath();
    ctx.ellipse(cx, mouthY, mw * (0.5 + open * 0.3), r * 0.06 + open * r * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (pucker > 0.4) {
    // Puckered kiss: small circle.
    ctx.beginPath();
    ctx.arc(cx, mouthY, r * 0.09, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // Line mouth curved by smile/frown, thinned by press.
    const curve = (smile - frown) * r * 0.22 * (1 - press * 0.6);
    ctx.beginPath();
    ctx.moveTo(cx - mw, mouthY);
    ctx.quadraticCurveTo(cx, mouthY + curve * 2, cx + mw, mouthY);
    ctx.stroke();
  }

  // Cheek blush for happy expressions.
  const blush = Math.max(t('cheeksSquintLeft'), t('cheeksSquintRight')) * (smile > 0.3 ? 1 : 0);
  if (blush > 0.1) {
    ctx.fillStyle = `rgba(255, 150, 140, ${0.25 + blush * 0.3})`;
    for (const side of [-1, 1] as const) {
      ctx.beginPath();
      ctx.ellipse(cx + side * r * 0.55, cy + r * 0.12, r * 0.13, r * 0.08, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
