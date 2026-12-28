export enum TouchControlsPlacement {
    Overlay,
    Beside,
    OverlayInLandscape,
}

export const FIT_RESERVED_TO_CONTROLS = 0;

export function touchControlsPlacementSchemaMembers(): Readonly<Record<string, TouchControlsPlacement>> {
    return {Overlay: TouchControlsPlacement.Overlay, Beside: TouchControlsPlacement.Beside, OverlayInLandscape: TouchControlsPlacement.OverlayInLandscape};
}

export function isTouchControlsPlacement(value: number): value is TouchControlsPlacement {
    return value === TouchControlsPlacement.Overlay || value === TouchControlsPlacement.Beside || value === TouchControlsPlacement.OverlayInLandscape;
}
