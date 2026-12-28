export const MAX_JSON_NESTING = 64;
export const MAX_WRAPPED_JSON_NESTING = 2 * MAX_JSON_NESTING;

const QUOTE = "\"".charCodeAt(0);
const ESCAPE = "\\".charCodeAt(0);
const LIST_START = "[".charCodeAt(0);
const LIST_END = "]".charCodeAt(0);
const OBJECT_START = "{".charCodeAt(0);
const OBJECT_END = "}".charCodeAt(0);

export function isNestedWithin(json: string, maxNesting: number): boolean {
    let nesting = 0, isInText = false;
    for (let at = 0; at < json.length; at++) {
        const code = json.charCodeAt(at);
        if (isInText) {
            if (code === ESCAPE) at++;
            else if (code === QUOTE) isInText = false;
        } else if (code === QUOTE) {
            isInText = true;
        } else if (code === LIST_START || code === OBJECT_START) {
            nesting++;
            if (nesting > maxNesting) return false;
        } else if (code === LIST_END || code === OBJECT_END) {
            nesting--;
        }
    }
    return true;
}

export function receivedJsonOf(json: string, maxNesting: number = MAX_JSON_NESTING): unknown {
    if (!isNestedWithin(json, maxNesting)) throw new Error(`received JSON that nests more than ${maxNesting} levels deep`);
    return JSON.parse(json);
}
