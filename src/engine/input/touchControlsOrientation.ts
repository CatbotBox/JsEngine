export enum TouchControlsOrientation {
    Any,
    Landscape,
}

export function touchControlsOrientationSchemaMembers(): Readonly<Record<string, TouchControlsOrientation>> {
    return {Any: TouchControlsOrientation.Any, Landscape: TouchControlsOrientation.Landscape};
}

export function isTouchControlsOrientation(value: number): value is TouchControlsOrientation {
    return value === TouchControlsOrientation.Any || value === TouchControlsOrientation.Landscape;
}
