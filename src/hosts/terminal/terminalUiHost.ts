import {UiHost} from "../../engine/ui/node/uiHost";
import type {TerminalOutput} from "./terminalOutput";

const OSC = "\x1b]";
const BEL = "\x07";
const SET_SELECTION_DATA = "52";
const CLIPBOARD_SELECTION = "c";
const PARAMETER_SEPARATOR = ";";
const WORLD_HANDLES_CLIPBOARD_KEYS = false;
const ASSUMED_WRITTEN = true;

function base64OfUtf8(text: string): string {
    const bytes = new TextEncoder().encode(text);
    let binary = "";
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
}

export function osc52ClipboardWrite(text: string): string {
    return `${OSC}${SET_SELECTION_DATA}${PARAMETER_SEPARATOR}${CLIPBOARD_SELECTION}${PARAMETER_SEPARATOR}${base64OfUtf8(text)}${BEL}`;
}

export function terminalUiHost(output: Pick<TerminalOutput, "write">): UiHost {
    return new UiHost({
        clipboard: {
            nativeEvents: WORLD_HANDLES_CLIPBOARD_KEYS,
            writeText: async text => {
                output.write(osc52ClipboardWrite(text));
                return ASSUMED_WRITTEN;
            },
        },
    });
}
