import type {HostCommandReader} from "../hostCommands/hostCommandReader";
import {flagOfField, HOST_WINDOW_CHANNEL_NAME, HOST_WINDOW_OPCODES, SET_FULLSCREEN_FIELDS, SET_KEEP_SCREEN_ON_FIELDS, SET_POINTER_HIDDEN_FIELDS, SET_TITLE_FIELDS} from "./hostWindowCommands";

export type HostWindowCommand =
    | {readonly kind: "reportState"}
    | {readonly kind: "setFullscreen"; readonly fullscreen: boolean}
    | {readonly kind: "setPointerHidden"; readonly hidden: boolean}
    | {readonly kind: "setTitle"; readonly title: string}
    | {readonly kind: "setKeepScreenOn"; readonly keepScreenOn: boolean};

const REPORT_STATE: HostWindowCommand = {kind: "reportState"};

export function readHostWindowCommand(reader: HostCommandReader): HostWindowCommand {
    if (reader.channel !== HOST_WINDOW_CHANNEL_NAME) throw new Error(`readHostWindowCommand: the record is on the "${reader.channel}" channel, not "${HOST_WINDOW_CHANNEL_NAME}"`);
    switch (reader.opcode) {
        case HOST_WINDOW_OPCODES.reportState:
            return REPORT_STATE;
        case HOST_WINDOW_OPCODES.setFullscreen:
            return {kind: "setFullscreen", fullscreen: flagOfField(reader.field(SET_FULLSCREEN_FIELDS.fullscreen))};
        case HOST_WINDOW_OPCODES.setPointerHidden:
            return {kind: "setPointerHidden", hidden: flagOfField(reader.field(SET_POINTER_HIDDEN_FIELDS.hidden))};
        case HOST_WINDOW_OPCODES.setTitle:
            return {kind: "setTitle", title: new TextDecoder().decode(reader.payload(SET_TITLE_FIELDS.title))};
        case HOST_WINDOW_OPCODES.setKeepScreenOn:
            return {kind: "setKeepScreenOn", keepScreenOn: flagOfField(reader.field(SET_KEEP_SCREEN_ON_FIELDS.keepScreenOn))};
        default:
            throw new Error(`readHostWindowCommand: ${reader.opcode} is not a window opcode`);
    }
}
