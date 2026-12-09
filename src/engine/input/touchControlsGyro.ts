export enum TouchGyroStick {
    None,
    Left,
    Right,
}

export enum TouchGyroDirection {
    Normal,
    Inverted,
}

export const DEFAULT_GYRO_FULL_TILT_DEGREES = 25;
export const DEFAULT_GYRO_DEADZONE_DEGREES = 3;

export function touchGyroStickSchemaMembers(): Readonly<Record<string, TouchGyroStick>> {
    return {None: TouchGyroStick.None, Left: TouchGyroStick.Left, Right: TouchGyroStick.Right};
}

export function touchGyroDirectionSchemaMembers(): Readonly<Record<string, TouchGyroDirection>> {
    return {Normal: TouchGyroDirection.Normal, Inverted: TouchGyroDirection.Inverted};
}

export function isTouchGyroStick(value: number): value is TouchGyroStick {
    return value === TouchGyroStick.None || value === TouchGyroStick.Left || value === TouchGyroStick.Right;
}

export function isTouchGyroDirection(value: number): value is TouchGyroDirection {
    return value === TouchGyroDirection.Normal || value === TouchGyroDirection.Inverted;
}
