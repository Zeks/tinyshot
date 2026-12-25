import type Konva from 'konva';

export type Tool = 'select' | 'rect' | 'ellipse' | 'arrow' | 'blur' | 'text' | 'erase';
export type Kind = 'base' | 'paste' | 'rect' | 'ellipse' | 'arrow' | 'text' | 'blur' | 'erase';

/** Image reference: the original screenshot, by stem + date folder (never an absolute path). */
export interface ImageRef { stem: string; dateFolder: string; }

export interface Serialized {
  kind: Kind;
  x: number; y: number; width: number; height: number;
  scaleX: number; scaleY: number;
  src?: string; ref?: ImageRef; text?: string; fontSize?: number; stroke?: string; strokeWidth?: number; fill?: string;
  points?: number[]; blurRadius?: number; /** 0–1; omitted when 1 (fully opaque). */
  opacity?: number;
}

/** A whole canvas as serialized: node positions are in stage coords, so the
 *  stage size must travel with them. Restoring nodes into a reset stage
 *  (e.g. the initial 1500px) and re-fitting re-grows/shifts the stage by
 *  the overflow on every round-trip, drifting the view until items leave
 *  the viewport. 0/undefined = unknown (legacy scene): fall back to the
 *  initial size and fit once; the next serialize captures the grown size. */
export interface SceneSnapshot {
  items: Serialized[];
  stageWidth: number;
  stageHeight: number;
}

/** `{stem, dateFolder}` for a screenshot/upload path (no node:path in the renderer). */
export function refOf(file: string): ImageRef {
  const parts = file.split(/[\\/]+/);
  const idx = Math.max(parts.lastIndexOf('screenshots'), parts.lastIndexOf('uploads'));
  const stem = parts[parts.length - 1].replace(/\.png$/i, '');
  const next = idx >= 0 ? parts[idx + 1] ?? '' : '';
  return { stem, dateFolder: /^\d{8}$/.test(next) ? next : '' };
}

export const getRef = (n: Konva.Node): ImageRef | undefined =>
  (n as Konva.Node & { tinyshotRef?: ImageRef }).tinyshotRef;
export function setRef(n: Konva.Node, ref: ImageRef): void {
  (n as Konva.Node & { tinyshotRef?: ImageRef }).tinyshotRef = ref;
}

export const kindOf = (n: Konva.Node): Kind =>
  (n as Konva.Node & { tinyshotKind?: Kind }).tinyshotKind ?? 'rect';
export function tag(n: Konva.Node, k: Kind): void {
  (n as Konva.Node & { tinyshotKind?: Kind }).tinyshotKind = k;
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}
