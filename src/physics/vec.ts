/** Minimal 2D helpers. Physics lives on the cloth plane; z is only used for spin. */

export interface Vec2 {
  x: number;
  y: number;
}

export function hypot2(x: number, y: number): number {
  return Math.hypot(x, y);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function sign(value: number): number {
  return value < 0 ? -1 : 1;
}
