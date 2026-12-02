import {Resource} from "../core/resource";
import type {GamepadSettings} from "./gamepadSettings";
import type {InputAction} from "./input";

const NO_ELAPSED_MS = 0;
const REPEATED = true;
const NOT_REPEATED = false;

export class GamepadStickRepeats extends Resource {
    private readonly heldByStick: boolean[] = [];
    private readonly repeatedSinceHeld: boolean[] = [];
    private readonly msSinceLastStep: number[] = [];
    private readonly repeatedThisFrame: boolean[] = [];

    public repeated(action: InputAction): boolean {
        return this.repeatedThisFrame[action] === REPEATED;
    }

    public beginFrame(): void {
        this.repeatedThisFrame.fill(NOT_REPEATED);
    }

    public advance(action: InputAction, heldByStick: boolean, deltaMs: number, settings: GamepadSettings): void {
        const continuing = heldByStick && this.heldByStick[action] === true;
        this.heldByStick[action] = heldByStick;
        if (!continuing) {
            this.repeatedSinceHeld[action] = NOT_REPEATED;
            this.msSinceLastStep[action] = NO_ELAPSED_MS;
            return;
        }
        const elapsedMs = this.msSinceLastStep[action] + deltaMs;
        const waitMs = this.repeatedSinceHeld[action] ? settings.stickRepeatIntervalMs : settings.stickRepeatDelayMs;
        if (elapsedMs < waitMs) {
            this.msSinceLastStep[action] = elapsedMs;
            return;
        }
        this.msSinceLastStep[action] = (elapsedMs - waitMs) % settings.stickRepeatIntervalMs;
        this.repeatedSinceHeld[action] = REPEATED;
        this.repeatedThisFrame[action] = REPEATED;
    }
}
