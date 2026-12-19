const WORD_BYTES = 4;

type FrameFields = Readonly<Record<string, unknown>>;

function isFields(value: unknown): value is FrameFields {
    return typeof value === "object" && value !== null;
}

function wordsOf(array: ArrayBufferView): ArrayLike<number> {
    const aligned = array.byteOffset % WORD_BYTES === 0 && array.byteLength % WORD_BYTES === 0;
    return aligned ? new Uint32Array(array.buffer, array.byteOffset, array.byteLength / WORD_BYTES) : new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
}

function sameArrays(a: ArrayBufferView, b: ArrayBufferView): boolean {
    if (a.byteLength !== b.byteLength || a.constructor !== b.constructor) return false;
    const aWords = wordsOf(a), bWords = wordsOf(b);
    for (let index = 0; index < aWords.length; index++) {
        if (aWords[index] !== bWords[index]) return false;
    }
    return true;
}

function sameValue(a: unknown, b: unknown): boolean {
    if (a === b) return true;
    if (ArrayBuffer.isView(a) && ArrayBuffer.isView(b)) return sameArrays(a, b);
    return isFields(a) && isFields(b) && !ArrayBuffer.isView(a) && !ArrayBuffer.isView(b) && !(a instanceof ArrayBuffer) && sameFields(a, b);
}

function sameFields(a: FrameFields, b: FrameFields): boolean {
    const keys = Object.keys(a);
    if (keys.length !== Object.keys(b).length) return false;
    return keys.every(key => Object.hasOwn(b, key) && sameValue(a[key], b[key]));
}

export function sameWorldFrame(shown: unknown, received: unknown): boolean {
    if (!isFields(shown) || !isFields(received) || shown === received) return false;
    return Object.values(received).some(field => ArrayBuffer.isView(field)) && sameFields(shown, received);
}
