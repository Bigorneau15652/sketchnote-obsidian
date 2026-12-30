// The picture behind the drawing of a page: a wallpaper (a picture repeated over the whole surface) or one single picture. Pure module: no page, no application.
import type { Box } from "./geometry";
import { isSafeImagePath } from "./elements";

export type PictureKind = `wallpaper` | `image`;
export type PictureFit = `cover` | `contain`;

export interface PagePicture {
  kind: PictureKind;
  // The path of the picture in the vault and its own size in pixels.
  path: string;
  width: number;
  height: number;
  // How much the picture lets the paper show through, from 0 (not at all) to 90.
  transparency: number;
  // The size of the repeated pattern of a wallpaper, in percent of the size of its picture.
  scale: number;
  // How one single picture sits on a sheet: it fills the sheet (its edges may be cut) or it is shown whole.
  fit: PictureFit;
  // On a page without limits, the place the single picture was fitted to; without it, the starting page.
  area?: Box;
}

// Beyond this enlargement one single picture looks really bad.
export const MAX_STRETCH = 2;

export const MAX_TRANSPARENCY = 90;
export const PICTURE_SCALE = { min: 5, max: 300 };

const within = (v: unknown, min: number, max: number): number | null => (typeof v === `number` && Number.isFinite(v) && v >= min && v <= max ? v : null);

function readArea(value: unknown): Box | null {
  if (typeof value !== `object` || value === null) return null;
  const v = value as Record<string, unknown>;
  const x = within(v.x, -1e6, 1e6);
  const y = within(v.y, -1e6, 1e6);
  const w = within(v.w, 1, 1e6);
  const h = within(v.h, 1, 1e6);
  return x === null || y === null || w === null || h === null ? null : { x, y, w, h };
}

// Reads the picture of a page from a file. Returns null when it is absent or not right: the page then has no picture.
export function readPagePicture(value: unknown): PagePicture | null {
  if (typeof value !== `object` || value === null) return null;
  const v = value as Record<string, unknown>;
  const kind = v.kind === `wallpaper` || v.kind === `image` ? v.kind : null;
  const path = typeof v.path === `string` && isSafeImagePath(v.path) ? v.path : null;
  const width = within(v.width, 1, 100000);
  const height = within(v.height, 1, 100000);
  const transparency = within(v.transparency, 0, MAX_TRANSPARENCY);
  const scale = within(v.scale, PICTURE_SCALE.min, PICTURE_SCALE.max);
  if (kind === null || path === null || width === null || height === null || transparency === null || scale === null) return null;
  const area = readArea(v.area);
  return { kind, path, width, height, transparency, scale, fit: v.fit === `contain` ? `contain` : `cover`, ...(area ? { area } : {}) };
}

// A picture that has just been chosen: the pattern of a wallpaper starts at about 200 pixels, never larger than its picture.
export function newPagePicture(kind: PictureKind, path: string, width: number, height: number): PagePicture {
  const scale = Math.min(100, Math.max(PICTURE_SCALE.min, Math.round((200 / Math.max(width, height)) * 100)));
  return { kind, path, width, height, transparency: 0, scale, fit: `cover` };
}

// The place of one single picture, or null for a wallpaper (it is everywhere). It is fitted, without distortion, to the sheet, or on a page without limits to the area it
// was given (the starting page without one): it fills it (its edges may be cut) or shows whole in its middle.
export function pictureBox(page: { width: number; height: number; unlimited?: boolean }, picture: PagePicture | undefined): Box | null {
  if (!picture || picture.kind !== `image`) return null;
  const target = (page.unlimited === true ? picture.area : undefined) ?? { x: 0, y: 0, w: page.width, h: page.height };
  if (picture.fit === `cover`) return { ...target };
  const k = Math.min(target.w / picture.width, target.h / picture.height);
  const w = picture.width * k;
  const h = picture.height * k;
  return { x: target.x + (target.w - w) / 2, y: target.y + (target.h - h) / 2, w, h };
}

// How many times the single picture is enlarged where it is shown. A drawing in SVG is never blurred: 0, as for a wallpaper.
export function pictureStretch(page: { width: number; height: number; unlimited?: boolean }, picture: PagePicture | undefined): number {
  const box = pictureBox(page, picture);
  if (!picture || !box || picture.path.toLowerCase().endsWith(`.svg`)) return 0;
  const w = box.w / picture.width;
  const h = box.h / picture.height;
  return picture.fit === `cover` ? Math.max(w, h) : Math.min(w, h);
}
