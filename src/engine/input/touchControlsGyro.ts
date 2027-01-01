export enum TouchGyroDirection {
    Normal,
    Inverted,
}

export const DEFAULT_GYRO_FULL_TILT_DEGREES = 25;
export const DEFAULT_GYRO_DEADZONE_DEGREES = 3;

export function touchGyroDirectionSchemaMembers(): Readonly<Record<string, TouchGyroDirection>> {
    return {Normal: TouchGyroDirection.Normal, Inverted: TouchGyroDirection.Inverted};
}

export function isTouchGyroDirection(value: number): value is TouchGyroDirection {
    return value === TouchGyroDirection.Normal || value === TouchGyroDirection.Inverted;
}
