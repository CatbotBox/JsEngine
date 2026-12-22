import {GamepadButton, Key} from "@jsengine/engine/input";

export const ControlDevice = {
    Key: "key",
    Pad: "pad",
} as const;

export type ControlDevice = typeof ControlDevice[keyof typeof ControlDevice];

export type ControlCode = string;

export const CONTROL_DEVICES: readonly ControlDevice[] = Object.values(ControlDevice);

export const PAD_BUTTONS: readonly GamepadButton[] = Object.values(GamepadButton).filter((button): button is GamepadButton => typeof button === "number");

const KEY_CODES: ReadonlySet<ControlCode> = new Set(Object.values(Key));
const PAD_CODES: ReadonlySet<ControlCode> = new Set(PAD_BUTTONS.map(padCodeOf));

const RESERVED_CODES: Readonly<Record<ControlDevice, ReadonlySet<ControlCode>>> = {
    [ControlDevice.Key]: new Set([
        Key.Escape, Key.Enter, Key.Tab, Key.Ctrl, Key.Alt, Key.Meta, Key.ContextMenu,
        Key.F1, Key.F2, Key.F3, Key.F4, Key.F5, Key.F6, Key.F7, Key.F8, Key.F9, Key.F10, Key.F11, Key.F12,
    ]),
    [ControlDevice.Pad]: new Set([GamepadButton.Start, GamepadButton.Select, GamepadButton.Home].map(padCodeOf)),
};

export const SPARE_CODES: Readonly<Record<ControlDevice, readonly ControlCode[]>> = {
    [ControlDevice.Key]: [
        Key.F, Key.Q, Key.E, Key.G, Key.V, Key.Z, Key.T, Key.B, Key.Y, Key.U, Key.I, Key.J, Key.K, Key.L, Key.M, Key.N, Key.P,
    ],
    [ControlDevice.Pad]: [
        GamepadButton.RightTrigger, GamepadButton.LeftTrigger, GamepadButton.RightBumper, GamepadButton.LeftBumper, GamepadButton.RightStick, GamepadButton.LeftStick,
        GamepadButton.South, GamepadButton.East, GamepadButton.West, GamepadButton.North,
        GamepadButton.DPadUp, GamepadButton.DPadDown, GamepadButton.DPadLeft, GamepadButton.DPadRight,
    ].map(padCodeOf),
};

const CONTROL_LABELS: Readonly<Record<ControlDevice, Readonly<Record<ControlCode, string>>>> = {
    [ControlDevice.Key]: {[Key.Enter]: "ENTER", [Key.Escape]: "ESC", [Key.PageUp]: "PAGE UP", [Key.PageDown]: "PAGE DOWN", [Key.ContextMenu]: "MENU"},
    [ControlDevice.Pad]: {
        LeftBumper: "LB", RightBumper: "RB", LeftTrigger: "LT", RightTrigger: "RT", LeftStick: "L3", RightStick: "R3",
        DPadUp: "D-PAD UP", DPadDown: "D-PAD DOWN", DPadLeft: "D-PAD LEFT", DPadRight: "D-PAD RIGHT",
    },
};

export function padCodeOf(button: GamepadButton): ControlCode {
    return GamepadButton[button];
}

export function padButtonOf(code: ControlCode): GamepadButton {
    return GamepadButton[code as keyof typeof GamepadButton];
}

export function isControlCode(device: ControlDevice, code: ControlCode): boolean {
    return (device === ControlDevice.Key ? KEY_CODES : PAD_CODES).has(code);
}

export function isReservedCode(device: ControlDevice, code: ControlCode): boolean {
    return RESERVED_CODES[device].has(code);
}

export function controlLabelOf(device: ControlDevice, code: ControlCode): string {
    return CONTROL_LABELS[device][code] ?? code.toUpperCase();
}
