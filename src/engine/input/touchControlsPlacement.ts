export enum TouchControlsPlacement {
    Overlay,
    Beside,
}

export const FIT_RESERVED_TO_CONTROLS = 0;

export function touchControlsPlacementSchemaMembers(): Readonly<Record<string, TouchControlsPlacement>> {
    return {Overlay: TouchControlsPlacement.Overlay, Beside: TouchControlsPlacement.Beside};
}

export function isTouchControlsPlacement(value: number): value is TouchControlsPlacement {
    return value === TouchControlsPlacement.Overlay || value === TouchControlsPlacement.Beside;
}
