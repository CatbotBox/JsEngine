import type {GamepadHapticActuator} from "./gamepadCommandPlayer";

export interface GamepadButtonSource {
    readonly pressed: boolean;
    readonly value: number;
}

export interface GamepadSource {
    readonly index: number;
    readonly id: string;
    readonly mapping: string;
    readonly connected: boolean;
    readonly buttons: readonly GamepadButtonSource[];
    readonly axes: readonly number[];
    readonly vibrationActuator?: GamepadHapticActuator | null;
}

export interface GamepadNavigator {
    getGamepads?(): readonly (GamepadSource | null)[];
}

export interface GamepadWindow {
    readonly navigator: GamepadNavigator;
    setTimeout(callback: () => void, delayMs: number): number;
    clearTimeout(handle: number): void;
}
