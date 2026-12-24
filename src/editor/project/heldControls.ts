export const PROJECT_ALLOW_CONTROLS_ROUTE = "allow-controls";

export interface ControlsChange {
    readonly who: string;
    readonly path: string;
}

export interface HeldControls {
    readonly revision: string;
    readonly changes: readonly ControlsChange[];
}

export interface AllowControlsRequest {
    readonly revision: string;
}

export interface AllowControlsResult {
    readonly heldOrNull: HeldControls | null;
}

type Fields = {readonly [key: string]: unknown};

function isObject(value: unknown): value is Fields {
    return typeof value === "object" && value !== null;
}

function isControlsChange(value: unknown): value is ControlsChange {
    return isObject(value) && typeof value.who === "string" && typeof value.path === "string";
}

export function isHeldControls(value: unknown): value is HeldControls {
    return isObject(value) && typeof value.revision === "string" && Array.isArray(value.changes) && value.changes.every(isControlsChange);
}

export function isAllowControlsResult(value: unknown): value is AllowControlsResult {
    return isObject(value) && (value.heldOrNull === null || isHeldControls(value.heldOrNull));
}
