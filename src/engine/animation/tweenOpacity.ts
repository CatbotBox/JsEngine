const TRANSPARENT = 0;
const OPAQUE = 1;

export function lerpOpacity(from: number, to: number, t: number): number {
    return Math.min(OPAQUE, Math.max(TRANSPARENT, (OPAQUE - t) * from + t * to));
}
