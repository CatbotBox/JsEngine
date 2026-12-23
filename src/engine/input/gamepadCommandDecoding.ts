import type {HostCommandReader} from "../hostCommands/hostCommandReader";
import {hostedChannelOf} from "../hostCommands/hostCommandScopeNames";
import {GAMEPAD_CHANNEL_NAME, GAMEPAD_OPCODES, RUMBLE_FIELDS, SET_POLL_INTERVAL_FIELDS} from "./gamepadCommands";

export type GamepadCommand =
    | {readonly kind: "rumble"; readonly pad: number; readonly durationMs: number; readonly strongMagnitude: number; readonly weakMagnitude: number}
    | {readonly kind: "setPollInterval"; readonly ms: number};

export function readGamepadCommand(reader: HostCommandReader): GamepadCommand {
    if (hostedChannelOf(reader.channel) !== GAMEPAD_CHANNEL_NAME) throw new Error(`readGamepadCommand: the record is on the "${reader.channel}" channel, not "${GAMEPAD_CHANNEL_NAME}"`);
    switch (reader.opcode) {
        case GAMEPAD_OPCODES.rumble:
            return {
                kind: "rumble",
                pad: reader.field(RUMBLE_FIELDS.pad),
                durationMs: reader.field(RUMBLE_FIELDS.durationMs),
                strongMagnitude: reader.field(RUMBLE_FIELDS.strong),
                weakMagnitude: reader.field(RUMBLE_FIELDS.weak),
            };
        case GAMEPAD_OPCODES.setPollInterval:
            return {kind: "setPollInterval", ms: reader.field(SET_POLL_INTERVAL_FIELDS.ms)};
        default:
            throw new Error(`readGamepadCommand: ${reader.opcode} is not a gamepad opcode`);
    }
}
