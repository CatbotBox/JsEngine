export const DESKTOP_FULLSCREEN_PATH = "/__window/fullscreen";
export const WINDOW_CLOSE_REQUEST_EVENT = "jsengine-window-close-request";

export type WindowCloseAnswer = "close" | "quitting" | "declined";

export interface DesktopFullscreenState {
    readonly fullscreen: boolean;
}

export function isDesktopFullscreenState(value: unknown): value is DesktopFullscreenState {
    return typeof value === "object" && value !== null && typeof (value as {fullscreen?: unknown}).fullscreen === "boolean";
}

export function desktopFullscreenStateOfText(text: string): DesktopFullscreenState | undefined {
    try {
        const parsed: unknown = JSON.parse(text);
        return isDesktopFullscreenState(parsed) ? {fullscreen: parsed.fullscreen} : undefined;
    } catch {
        return undefined;
    }
}

export function desktopFullscreenStateText(fullscreen: boolean): string {
    const state: DesktopFullscreenState = {fullscreen};
    return JSON.stringify(state);
}
