export const GAMEPAD_CHANNEL_NAME = "gamepad";

export const GAMEPAD_OPCODES = {
    rumble: 1,
    setPollInterval: 2,
} as const;

export const RUMBLE_FIELDS = {pad: 0, durationMs: 1, strong: 2, weak: 3} as const;
export const SET_POLL_INTERVAL_FIELDS = {ms: 0} as const;
