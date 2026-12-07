import type {World} from "../core";
import {activeRenderBackend} from "../rendering/renderBackend";
import type {RenderBackendKind} from "../rendering/renderBackend";

export type UiLook = "terminal" | "window";

export const UI_LOOKS: Readonly<Record<UiLook, UiLook>> = {terminal: "terminal", window: "window"};

export type UiLookThemes<Theme> = Partial<Record<UiLook, Theme>>;

const WINDOW_LOOK_BACKENDS: readonly RenderBackendKind[] = ["pixels", "gpu"];

export function uiLookOf(world: World): UiLook {
    const backend = activeRenderBackend(world);
    return backend !== undefined && WINDOW_LOOK_BACKENDS.includes(backend) ? UI_LOOKS.window : UI_LOOKS.terminal;
}

export function builtInLookTheme<Theme extends object>(themes: UiLookThemes<Theme>, look: UiLook, themeClass: new () => Theme, windowFields: () => Partial<Theme>): Theme {
    return themes[look] ??= look === UI_LOOKS.window ? Object.assign(new themeClass(), windowFields()) : new themeClass();
}
