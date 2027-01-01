export const HOST_WINDOW_CHANNEL_NAME = "window";

export const HOST_WINDOW_OPCODES = {
    reportState: 1,
    setFullscreen: 2,
    setPointerHidden: 3,
    setTitle: 4,
    setKeepScreenOn: 5,
    setOrientation: 6,
} as const;

export const SET_FULLSCREEN_FIELDS = {fullscreen: 0} as const;
export const SET_POINTER_HIDDEN_FIELDS = {hidden: 0} as const;
export const SET_TITLE_FIELDS = {title: 0} as const;
export const SET_KEEP_SCREEN_ON_FIELDS = {keepScreenOn: 0} as const;
export const SET_ORIENTATION_FIELDS = {orientation: 0} as const;

const FIELD_ON = 1;
const FIELD_OFF = 0;

export function fieldOfFlag(on: boolean): number {
    return on ? FIELD_ON : FIELD_OFF;
}

export function flagOfField(field: number): boolean {
    return field !== FIELD_OFF;
}
