export interface WindowBounds {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

export interface GameWindowPlacement {
    readonly fullscreen: boolean;
    readonly maximized: boolean;
    readonly bounds: WindowBounds;
}

export interface FullscreenShortcutInput {
    readonly type: string;
    readonly key: string;
    readonly alt: boolean;
    readonly control: boolean;
    readonly meta: boolean;
}

export const GAME_WINDOW_FILE = "game-window.json";

const KEY_DOWN = "keyDown";
const FULLSCREEN_KEY = "F11";
const ALT_FULLSCREEN_KEY = "Enter";
const WINDOWED_ASPECT_WIDTH = 16;
const WINDOWED_ASPECT_HEIGHT = 9;
const WINDOWED_WORK_AREA_FRACTION = 0.8;
const MIN_WINDOWED_ASPECT_UNIT_PX = 40;
const HALF = 0.5;

export function isFullscreenShortcut(input: FullscreenShortcutInput): boolean {
    if (input.type !== KEY_DOWN || input.control || input.meta) return false;
    return input.key === FULLSCREEN_KEY ? !input.alt : input.key === ALT_FULLSCREEN_KEY && input.alt;
}

export function defaultWindowedBounds(workArea: WindowBounds): WindowBounds {
    const fittedUnit = Math.floor(Math.min(workArea.width / WINDOWED_ASPECT_WIDTH, workArea.height / WINDOWED_ASPECT_HEIGHT) * WINDOWED_WORK_AREA_FRACTION);
    const unit = Math.max(MIN_WINDOWED_ASPECT_UNIT_PX, fittedUnit);
    const width = Math.min(workArea.width, unit * WINDOWED_ASPECT_WIDTH);
    const height = Math.min(workArea.height, unit * WINDOWED_ASPECT_HEIGHT);
    return {x: Math.round(workArea.x + (workArea.width - width) * HALF), y: Math.round(workArea.y + (workArea.height - height) * HALF), width, height};
}

export function clampedScreenBounds(bounds: WindowBounds, area: WindowBounds): WindowBounds {
    const width = Math.min(bounds.width, area.width);
    const height = Math.min(bounds.height, area.height);
    return {
        x: Math.max(area.x, Math.min(bounds.x, area.x + area.width - width)),
        y: Math.max(area.y, Math.min(bounds.y, area.y + area.height - height)),
        width,
        height,
    };
}

function isPositiveWhole(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function isBounds(value: unknown): value is WindowBounds {
    if (typeof value !== "object" || value === null) return false;
    const bounds = value as Partial<Record<keyof WindowBounds, unknown>>;
    return Number.isInteger(bounds.x) && Number.isInteger(bounds.y) && isPositiveWhole(bounds.width) && isPositiveWhole(bounds.height);
}

export function placementOfText(textOrUndefined: string | undefined): GameWindowPlacement | undefined {
    if (textOrUndefined === undefined) return undefined;
    try {
        const parsed = JSON.parse(textOrUndefined) as Partial<Record<keyof GameWindowPlacement, unknown>>;
        if (typeof parsed.fullscreen !== "boolean" || typeof parsed.maximized !== "boolean" || !isBounds(parsed.bounds)) return undefined;
        const {x, y, width, height} = parsed.bounds;
        return {fullscreen: parsed.fullscreen, maximized: parsed.maximized, bounds: {x, y, width, height}};
    } catch {
        return undefined;
    }
}

export function placementText(placement: GameWindowPlacement): string {
    return JSON.stringify(placement);
}
