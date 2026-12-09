export const TOUCH_CONTROLS_PAD = 15;

export const TOUCH_CONTROLS_CHANNEL_NAME = "touchControls";

export const TOUCH_CONTROLS_OPCODES = {
    showLayout: 1,
    remove: 2,
} as const;

export const SHOW_LAYOUT_FIELDS = {visibility: 0, leftStick: 1, rightStick: 2, opacity: 3, buttonCount: 4, firstButton: 5} as const;
export const SHOW_LAYOUT_BUTTON_FIELDS = {button: 0, labelPayload: 1, count: 2} as const;

const FIELD_ON = 1;
const FIELD_OFF = 0;

export function fieldOfShown(shown: boolean): number {
    return shown ? FIELD_ON : FIELD_OFF;
}

export function shownOfField(field: number): boolean {
    return field !== FIELD_OFF;
}
