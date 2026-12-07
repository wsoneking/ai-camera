/**
 * The photo wall: the background canvas where finished rounds are pinned as
 * polaroid-style cards — photo, pose name, score — arranged in a loose grid
 * with a slight random tilt so it feels like a wall, not a spreadsheet.
 */

const CARD_W = 190;
const CARD_H = 260;

interface Pinned {
  photo: HTMLCanvasElement;
  poseName: string;
  score: number;
  verdict: string;
  /** 0–1 slot position along the wall. */
  slot: number;
  tilt: number;
  /** Entrance animation progress, 0–1. */
  born: number;
}

export class PhotoWall {
  private ctx: CanvasRenderingContext2D;
  private pinned: Pinned[] = [];
  private w = 0;
  private h = 0;

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法创建 2D 上下文');
    this.ctx = ctx;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  private resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = this.w * dpr;
    this.canvas.height = this.h * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** Columns depend on viewport width; cards fill row by row. */
  private cols(): number {
    if (this.w < 640) return 2;
    if (this.w < 1024) return 3;
    if (this.w < 1600) return 5;
    return 6;
  }

  pin(photo: HTMLCanvasElement, poseName: string, score: number, verdict: string): void {
    this.pinned.push({
      photo,
      poseName,
      score,
      verdict,
      slot: this.pinned.length,
      tilt: (Math.random() - 0.5) * 0.09,
      born: 0,
    });
  }

  /** Animates one frame. dt in seconds. */
  render(dt: number): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);
    this.paintBackdrop(ctx);

    const cols = this.cols();
    const rows = Math.ceil(Math.max(this.pinned.length, 1) / cols);
    const gapX = (this.w - cols * CARD_W) / (cols + 1);
    const gapY = Math.max(18, (this.h - rows * CARD_H) / (rows + 1));

    for (const card of this.pinned) {
      card.born = Math.min(1, card.born + dt * 2.2);
      const col = card.slot % cols;
      const row = Math.floor(card.slot / cols);
      const x = gapX + col * (CARD_W + gapX);
      const y = gapY + row * (CARD_H + gapY);
      this.paintCard(ctx, card, x, y);
    }
  }

  private paintBackdrop(ctx: CanvasRenderingContext2D): void {
    const g = ctx.createRadialGradient(
      this.w / 2, this.h * 0.2, 0,
      this.w / 2, this.h * 0.2, Math.max(this.w, this.h)
    );
    g.addColorStop(0, '#101a2e');
    g.addColorStop(1, '#05070d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.w, this.h);
  }

  private paintCard(
    ctx: CanvasRenderingContext2D,
    card: Pinned,
    x: number,
    y: number
  ): void {
    const ease = 1 - Math.pow(1 - card.born, 3);
    ctx.save();
    ctx.translate(x + CARD_W / 2, y + CARD_H / 2);
    ctx.rotate(card.tilt);
    ctx.scale(0.8 + 0.2 * ease, 0.8 + 0.2 * ease);
    ctx.globalAlpha = ease;
    ctx.translate(-CARD_W / 2, -CARD_H / 2);

    // Card body.
    ctx.fillStyle = 'rgba(234, 242, 255, 0.94)';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    roundRect(ctx, 0, 0, CARD_W, CARD_H, 10);
    ctx.fill();
    ctx.shadowColor = 'transparent';

    // Photo area: 4:3 inside the card with a small border.
    const pw = CARD_W - 20;
    const ph = pw * 0.75;
    ctx.save();
    roundRect(ctx, 10, 10, pw, ph, 6);
    ctx.clip();
    ctx.drawImage(card.photo, 10, 10, pw, ph);
    ctx.restore();

    // Score badge.
    const score = card.score;
    ctx.fillStyle = scoreColor(score);
    ctx.beginPath();
    ctx.arc(CARD_W - 26, 26, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#05070d';
    ctx.font = '700 16px ui-sans-serif, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(score), CARD_W - 26, 27);

    // Caption.
    ctx.fillStyle = '#20242e';
    ctx.font = '600 15px ui-sans-serif, -apple-system, "PingFang SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(card.poseName, 14, 10 + ph + 26);

    ctx.fillStyle = 'rgba(32, 36, 46, 0.55)';
    ctx.font = '12px ui-sans-serif, -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(card.verdict, 14, 10 + ph + 46);

    ctx.restore();
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function scoreColor(score: number): string {
  if (score >= 90) return '#7ce7c1';
  if (score >= 75) return '#9ad1ff';
  if (score >= 55) return '#ffd79a';
  if (score >= 35) return '#ffb27ce';
  return '#ff9d9d';
}
