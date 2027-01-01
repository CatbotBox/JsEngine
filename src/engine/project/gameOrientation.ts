export const GAME_ORIENTATIONS = ["any", "landscape", "portrait"] as const;

export type GameOrientation = typeof GAME_ORIENTATIONS[number];

export const DEFAULT_GAME_ORIENTATION: GameOrientation = "any";

export function isGameOrientation(value: unknown): value is GameOrientation {
    return GAME_ORIENTATIONS.some(orientation => orientation === value);
}
