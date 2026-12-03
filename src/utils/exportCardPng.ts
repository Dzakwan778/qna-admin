import type { CardThemeId } from '../types/message';

export interface CardRenderOptions {
  senderName: string;
  message: string;
  watermark: string;
  theme: CardThemeId;
}

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;

interface ThemePalette {
  outerBgStart: string;
  outerBgEnd: string;
  cardBg: string;
  cardBorder: string;
  cardShadow: string;
  accent: string;
  headerBg: string;
  headerText: string;
  senderText: string;
  bodyText: string;
  divider: string;
  watermarkText: string;
  badgeBg: string;
}

const THEME_PALETTES: Record<CardThemeId, ThemePalette> = {
  'clean-white': {
    outerBgStart: '#F8FAFC',
    outerBgEnd: '#EEF2F7',
    cardBg: '#FFFFFF',
    cardBorder: '#E2E8F0',
    cardShadow: 'rgba(15, 23, 42, 0.08)',
    accent: '#0066CC',
    headerBg: '#0066CC',
    headerText: '#FFFFFF',
    senderText: '#0066CC',
    bodyText: '#0F172A',
    divider: '#E2E8F0',
    watermarkText: '#64748B',
    badgeBg: 'rgba(0, 102, 204, 0.08)',
  },
  'blue-focus': {
    outerBgStart: '#0066CC',
    outerBgEnd: '#004E9E',
    cardBg: '#FFFFFF',
    cardBorder: 'rgba(255, 255, 255, 0.25)',
    cardShadow: 'rgba(0, 30, 70, 0.24)',
    accent: '#0066CC',
    headerBg: '#0066CC',
    headerText: '#FFFFFF',
    senderText: '#0066CC',
    bodyText: '#0F172A',
    divider: '#E2E8F0',
    watermarkText: '#64748B',
    badgeBg: 'rgba(0, 102, 204, 0.08)',
  },
  'slate-dark': {
    outerBgStart: '#0F172A',
    outerBgEnd: '#090E1A',
    cardBg: '#1E293B',
    cardBorder: '#334155',
    cardShadow: 'rgba(0, 0, 0, 0.45)',
    accent: '#38BDF8',
    headerBg: '#0066CC',
    headerText: '#FFFFFF',
    senderText: '#60A5FA',
    bodyText: '#F8FAFC',
    divider: '#334155',
    watermarkText: '#94A3B8',
    badgeBg: 'rgba(56, 189, 248, 0.12)',
  },
};

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  const lines: string[] = [];

  for (let pIndex = 0; pIndex < paragraphs.length; pIndex += 1) {
    const paragraph = paragraphs[pIndex].trim();
    if (!paragraph) {
      if (lines.length > 0 && lines[lines.length - 1] !== '') {
        lines.push('');
      }
      continue;
    }

    const words = paragraph.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        currentLine = candidate;
        continue;
      }

      if (currentLine) {
        lines.push(currentLine);
        currentLine = '';
      }

      // Break unusually long uninterrupted tokens (e.g. URLs or repeated chars) safely
      if (ctx.measureText(word).width > maxWidth) {
        let chunk = '';
        for (const char of word) {
          const nextChunk = chunk + char;
          if (ctx.measureText(nextChunk).width > maxWidth && chunk.length > 0) {
            lines.push(chunk);
            chunk = char;
          } else {
            chunk = nextChunk;
          }
        }
        currentLine = chunk;
      } else {
        currentLine = word;
      }
    }

    if (currentLine) {
      lines.push(currentLine);
    }
  }

  return lines.length > 0 ? lines : [''];
}

function fitMessageTypography(
  ctx: CanvasRenderingContext2D,
  message: string,
  maxWidth: number,
  maxHeight: number,
): { fontSize: number; lineHeight: number; lines: string[] } {
  const candidateSizes = [52, 46, 42, 38, 34, 30, 27, 24];

  for (const fontSize of candidateSizes) {
    const lineHeight = Math.round(fontSize * 1.42);
    ctx.font = `500 ${fontSize}px "DM Sans", system-ui, -apple-system, sans-serif`;
    const lines = wrapTextLines(ctx, message, maxWidth);
    const totalHeight = lines.length * lineHeight;

    if (totalHeight <= maxHeight) {
      return { fontSize, lineHeight, lines };
    }
  }

  const fallbackSize = 22;
  const fallbackLineHeight = Math.round(fallbackSize * 1.38);
  ctx.font = `500 ${fallbackSize}px "DM Sans", system-ui, -apple-system, sans-serif`;
  const allLines = wrapTextLines(ctx, message, maxWidth);
  const maxVisibleLines = Math.max(1, Math.floor(maxHeight / fallbackLineHeight));
  const clippedLines = allLines.slice(0, maxVisibleLines);
  if (allLines.length > maxVisibleLines && clippedLines.length > 0) {
    const last = clippedLines[clippedLines.length - 1];
    clippedLines[clippedLines.length - 1] =
      last.length > 3 ? `${last.slice(0, last.length - 3)}...` : `${last}...`;
  }

  return {
    fontSize: fallbackSize,
    lineHeight: fallbackLineHeight,
    lines: clippedLines,
  };
}

function drawSpeechIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const r = size * 0.44;
  const cx = x + size / 2;
  const cy = y + size / 2;

  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI * 0.78, Math.PI * 2.55);
  ctx.lineTo(cx - r * 0.85, cy + r * 0.92);
  ctx.closePath();
  ctx.stroke();

  ctx.restore();
}

export async function renderMessageCardToCanvas(
  canvas: HTMLCanvasElement,
  options: CardRenderOptions,
): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context tidak tersedia di browser ini.');
  }

  const palette = THEME_PALETTES[options.theme];
  const senderLabel = options.senderName.trim() || 'Anonim';
  const watermarkLabel = options.watermark.trim() || 'tanya.anonim';

  // 1. Background 4:5 canvas
  const bgGradient = ctx.createLinearGradient(0, 0, 0, CARD_HEIGHT);
  bgGradient.addColorStop(0, palette.outerBgStart);
  bgGradient.addColorStop(1, palette.outerBgEnd);
  ctx.fillStyle = bgGradient;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // 2. Main Clean Floating Card
  const cardX = 88;
  const cardY = 128;
  const cardW = CARD_WIDTH - cardX * 2;
  const cardH = CARD_HEIGHT - cardY * 2;
  const cardRadius = 44;

  ctx.save();
  ctx.shadowColor = palette.cardShadow;
  ctx.shadowBlur = 54;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 20;
  ctx.fillStyle = palette.cardBg;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, cardRadius);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = palette.cardBorder;
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, cardRadius);
  ctx.stroke();

  // 3. Top Header Strip inside card (Sender Name only — clean & minimal)
  const innerPadX = 68;
  const headerH = 148;

  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, cardRadius);
  ctx.clip();

  ctx.fillStyle = palette.headerBg;
  ctx.fillRect(cardX, cardY, cardW, headerH);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
  ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('Pesan dari', cardX + innerPadX, cardY + 50);

  ctx.fillStyle = palette.headerText;
  ctx.font = '700 34px "Plus Jakarta Sans", system-ui, sans-serif';
  let displaySender = senderLabel;
  const maxSenderW = cardW - innerPadX * 2;
  while (ctx.measureText(displaySender).width > maxSenderW && displaySender.length > 3) {
    displaySender = `${displaySender.slice(0, -4)}...`;
  }
  ctx.fillText(displaySender, cardX + innerPadX, cardY + 98);
  ctx.restore();

  // 4. Message Body (vertically centered in generous reading zone)
  const bodyTop = cardY + headerH + 56;
  const footerHeight = 110;
  const bodyBottom = cardY + cardH - footerHeight - 40;
  const bodyMaxW = cardW - innerPadX * 2;
  const bodyMaxH = bodyBottom - bodyTop;

  const { fontSize, lineHeight, lines } = fitMessageTypography(
    ctx,
    options.message.trim(),
    bodyMaxW,
    bodyMaxH,
  );

  const textBlockHeight = lines.length * lineHeight;
  const startY = bodyTop + Math.max(0, (bodyMaxH - textBlockHeight) / 2) + fontSize * 0.45;

  ctx.fillStyle = palette.bodyText;
  ctx.font = `500 ${fontSize}px "DM Sans", system-ui, -apple-system, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  lines.forEach((line, index) => {
    ctx.fillText(line, cardX + innerPadX, startY + index * lineHeight);
  });

  // 5. Subtle Bottom Watermark (no UI buttons/controls)
  const dividerY = cardY + cardH - footerHeight;
  ctx.strokeStyle = palette.divider;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cardX + innerPadX, dividerY);
  ctx.lineTo(cardX + cardW - innerPadX, dividerY);
  ctx.stroke();

  const footerCenterY = dividerY + footerHeight / 2;
  drawSpeechIcon(ctx, cardX + innerPadX, footerCenterY - 15, 30, palette.accent);

  ctx.fillStyle = palette.watermarkText;
  ctx.font = '600 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(watermarkLabel, cardX + innerPadX + 44, footerCenterY + 1);
}

export async function exportMessageCardPngBlob(options: CardRenderOptions): Promise<Blob> {
  const canvas = document.createElement('canvas');
  await renderMessageCardToCanvas(canvas, options);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Gagal menghasilkan file gambar PNG.'));
          return;
        }
        resolve(blob);
      },
      'image/png',
      1,
    );
  });
}
