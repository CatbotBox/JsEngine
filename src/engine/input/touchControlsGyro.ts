export enum TouchGyroMode {
    Off,
    Button,
    Automatic,
}

export enum TouchGyroDirection {
    Normal,
    Inverted,
}

export const DEFAULT_GYRO_FULL_TILT_DEGREES = 25;
export const DEFAULT_GYRO_DEADZONE_DEGREES = 3;

export function touchGyroModeSchemaMembers(): Readonly<Record<string, TouchGyroMode>> {
    return {Off: TouchGyroMode.Off, Button: TouchGyroMode.Button, Automatic: TouchGyroMode.Automatic};
}

export function isTouchGyroMode(value: number): value is TouchGyroMode {
    return value === TouchGyroMode.Off || value === TouchGyroMode.Button || value === TouchGyroMode.Automatic;
}

export function touchGyroDirectionSchemaMembers(): Readonly<Record<string, TouchGyroDirection>> {
    return {Normal: TouchGyroDirection.Normal, Inverted: TouchGyroDirection.Inverted};
}

export function isTouchGyroDirection(value: number): value is TouchGyroDirection {
    return value === TouchGyroDirection.Normal || value === TouchGyroDirection.Inverted;
}
