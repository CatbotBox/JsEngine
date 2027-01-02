export const TOUCH_CONTROLS_PAD = 15;

export const TOUCH_CONTROLS_CHANNEL_NAME = "touchControls";

export const TOUCH_CONTROLS_OPCODES = {
    showLayout: 1,
    remove: 2,
    switchedFromTouch: 3,
    recalibrateTilt: 4,
    conceal: 5,
    reveal: 6,
    shareWithUi: 7,
    stopSharingWithUi: 8,
} as const;

export const SHOW_LAYOUT_FIELDS = {
    visibility: 0,
    leftStick: 1,
    rightStick: 2,
    opacity: 3,
    gyroMode: 4,
    gyroFullTiltDegrees: 5,
    gyroDeadzoneDegrees: 6,
    gyroXDirection: 7,
    gyroYDirection: 8,
    placement: 9,
    reservedCssPx: 10,
    leftStickStyle: 11,
    leftStickLabelPayload: 12,
    rightStickLabelPayload: 13,
    buttonCount: 14,
    firstButton: 15,
} as const;
export const SHOW_LAYOUT_BUTTON_FIELDS = {button: 0, labelPayload: 1, count: 2} as const;

const FIELD_ON = 1;
const FIELD_OFF = 0;

export function fieldOfShown(shown: boolean): number {
    return shown ? FIELD_ON : FIELD_OFF;
}

export function shownOfField(field: number): boolean {
    return field !== FIELD_OFF;
}
