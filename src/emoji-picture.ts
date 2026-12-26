// Draws an emoji as a picture (PNG with a transparent background) with the colour emoji font of the computer: the picture is kept in the vault, so that it looks the same on any computer.
import { emojiFileName } from "./emoji";

// The size of the letter that is drawn (the picture is a little bigger).
const SIDE = 256;

// Returns the picture of an emoji as a file, or null when the computer cannot draw it (nothing appears).
export async function emojiFile(cluster: string): Promise<File | null> {
  const canvas = createEl(`canvas`);
  const ctx = canvas.getContext(`2d`, { willReadFrequently: true });
  if (!ctx) return null;
  const font = `${SIDE}px Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji, Twemoji Mozilla, sans-serif`;
  ctx.font = font;
  const width = Math.max(1, Math.ceil(ctx.measureText(cluster).width));
  canvas.width = width + 2 * SIDE * 0.1;
  canvas.height = Math.ceil(SIDE * 1.5);
  // The size of a canvas resets its context.
  ctx.font = font;
  ctx.textBaseline = `alphabetic`;
  ctx.fillText(cluster, SIDE * 0.1, SIDE * 1.15);
  const box = inkBox(ctx.getImageData(0, 0, canvas.width, canvas.height));
  if (box === null) return null;
  const pad = 6;
  const out = createEl(`canvas`);
  out.width = box.w + 2 * pad;
  out.height = box.h + 2 * pad;
  const outCtx = out.getContext(`2d`);
  if (!outCtx) return null;
  outCtx.drawImage(canvas, box.x, box.y, box.w, box.h, pad, pad, box.w, box.h);
  const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, `image/png`));
  return blob ? new File([blob], emojiFileName(cluster), { type: `image/png` }) : null;
}

// Returns the smallest box that holds every visible point of a picture, or null when nothing is drawn.
function inkBox(data: ImageData): { x: number; y: number; w: number; h: number } | null {
  let minX = data.width;
  let minY = data.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < data.height; y++) {
    for (let x = 0; x < data.width; x++) {
      if (data.data[(y * data.width + x) * 4 + 3] < 8) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}
