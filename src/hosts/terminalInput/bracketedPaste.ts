const CSI = "\x1b[";
const BRACKETED_PASTE_MODE = "?2004";
const NO_PARTIAL_MARKER = 0;

export const ENABLE_BRACKETED_PASTE = `${CSI}${BRACKETED_PASTE_MODE}h`;
export const DISABLE_BRACKETED_PASTE = `${CSI}${BRACKETED_PASTE_MODE}l`;
export const BRACKETED_PASTE_START = /\x1b\[200~/y;
export const BRACKETED_PASTE_END = `${CSI}201~`;

export function partialMarkerLengthAtEnd(text: string, from: number, marker: string): number {
    for (let length = Math.min(marker.length - 1, text.length - from); length > NO_PARTIAL_MARKER; length--) {
        if (text.startsWith(marker.slice(0, length), text.length - length)) return length;
    }
    return NO_PARTIAL_MARKER;
}
