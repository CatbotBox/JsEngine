export enum GamepadAxis {
    LeftX = 0,
    LeftY = 1,
    RightX = 2,
    RightY = 3,
    TiltX = 16,
    TiltY = 17,
}

export const GAMEPAD_AXIS_SLOT_COUNT = GamepadAxis.TiltY + 1;

export function isTiltAxis(axis: number): boolean {
    return axis === GamepadAxis.TiltX || axis === GamepadAxis.TiltY;
}

export enum GamepadStick {
    Left = 0,
    Right = 1,
}

export enum GamepadAxisDirection {
    Positive = 1,
    Negative = -1,
}
