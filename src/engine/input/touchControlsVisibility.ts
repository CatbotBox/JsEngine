export enum TouchControlsVisibility {
    Auto,
    Always,
    Never,
}

export function touchControlsVisibilitySchemaMembers(): Readonly<Record<string, TouchControlsVisibility>> {
    return {Auto: TouchControlsVisibility.Auto, Always: TouchControlsVisibility.Always, Never: TouchControlsVisibility.Never};
}

export function isTouchControlsVisibility(value: number): value is TouchControlsVisibility {
    return value === TouchControlsVisibility.Auto || value === TouchControlsVisibility.Always || value === TouchControlsVisibility.Never;
}
