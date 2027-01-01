import {GamepadAxis, GamepadAxisDirection, isTiltAxis} from "../../input/gamepadAxis";
import {GamepadButton} from "../../input/gamepadButton";
import type {Gamepads} from "../../input/gamepads";
import {GAMEPAD_SLOT_LIMIT} from "../../input/inputEvent";
import type {UiCapturedInput} from "./uiCapturedInput";

export const BINDING_STICK_DEFLECTION = 0.5;
export const UNKNOWN_PAD_LAYOUT = "unknownPadLayout";

type HeardPadInput = UiCapturedInput | typeof UNKNOWN_PAD_LAYOUT;

export class UiGamepadListener {
    private readonly _buttons = Object.values(GamepadButton).filter((value): value is GamepadButton => typeof value === "number");
    private readonly _axes = Object.values(GamepadAxis).filter((value): value is GamepadAxis => typeof value === "number" && !isTiltAxis(value));
    private readonly _directions: readonly GamepadAxisDirection[] = [GamepadAxisDirection.Positive, GamepadAxisDirection.Negative];
    private readonly _held = new Set<number>();

    public begin(gamepadsOrNone: Gamepads | undefined): void {
        this._held.clear();
        if (gamepadsOrNone === undefined) return;
        for (let pad = 0; pad < GAMEPAD_SLOT_LIMIT; pad++) this.newPush(gamepadsOrNone, pad);
    }

    public heard(gamepads: Gamepads): HeardPadInput | undefined {
        for (let pad = 0; pad < GAMEPAD_SLOT_LIMIT; pad++) {
            if (!gamepads.connected(pad)) continue;
            const button = this._buttons.find(each => gamepads.buttonPressed(pad, each));
            const push = this.newPush(gamepads, pad);
            if (button === undefined && push === undefined) continue;
            if (!gamepads.hasStandardMapping(pad) && !gamepads.hasLayout(pad)) return UNKNOWN_PAD_LAYOUT;
            return button === undefined ? push : {kind: "gamepadButton", button};
        }
        return undefined;
    }

    private newPush(gamepads: Gamepads, pad: number): UiCapturedInput | undefined {
        let found: UiCapturedInput | undefined;
        this._axes.forEach((axis, axisSlot) => this._directions.forEach((direction, directionSlot) => {
            const push = this.pushOf(pad, axisSlot, directionSlot);
            if (gamepads.rawAxis(pad, axis) * direction < BINDING_STICK_DEFLECTION) {
                this._held.delete(push);
                return;
            }
            if (!this._held.has(push)) found ??= {kind: "gamepadAxis", axis, direction};
            this._held.add(push);
        }));
        return found;
    }

    private pushOf(pad: number, axisSlot: number, directionSlot: number): number {
        return (pad * this._axes.length + axisSlot) * this._directions.length + directionSlot;
    }
}
