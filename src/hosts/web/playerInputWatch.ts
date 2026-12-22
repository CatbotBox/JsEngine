import type {GamepadNavigator} from "./gamepadSource";

export const GAMEPAD_WATCH_INTERVAL_MS = 100;

const INPUT_EVENTS = ["keydown", "pointerdown", "pointerup", "touchend"] as const;
const CAPTURE = {capture: true};

type PlayerInputEvent = typeof INPUT_EVENTS[number];

export interface PlayerInputWindow {
    readonly navigator: GamepadNavigator;
    readonly document: {hasFocus(): boolean};
    addEventListener(type: PlayerInputEvent, listener: () => void, options: {readonly capture: boolean}): void;
    removeEventListener(type: PlayerInputEvent, listener: () => void, options: {readonly capture: boolean}): void;
    setInterval(callback: () => void, intervalMs: number): number;
    clearInterval(handle: number): void;
}

function gamepadButtonPressed(navigator: GamepadNavigator): boolean {
    try {
        return navigator.getGamepads?.().some(pad => pad?.buttons.some(button => button.pressed) === true) === true;
    } catch {
        return false;
    }
}

export function watchPlayerInput(view: PlayerInputWindow, onInput: () => void): () => void {
    for (const type of INPUT_EVENTS) view.addEventListener(type, onInput, CAPTURE);
    const gamepadWatch = view.setInterval(() => {
        if (view.document.hasFocus() && gamepadButtonPressed(view.navigator)) onInput();
    }, GAMEPAD_WATCH_INTERVAL_MS);
    return () => {
        for (const type of INPUT_EVENTS) view.removeEventListener(type, onInput, CAPTURE);
        view.clearInterval(gamepadWatch);
    };
}
