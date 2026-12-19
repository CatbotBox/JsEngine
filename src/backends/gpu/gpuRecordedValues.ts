type RecordedObject = Readonly<Record<string, unknown>>;
type ViewConstructor = new (buffer: ArrayBufferLike) => ArrayBufferView;

const WORD_BYTES = 4;

function isPlainObject(value: unknown): value is RecordedObject {
    if (typeof value !== "object" || value === null) return false;
    const prototype: unknown = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
}

export function bytesOf(view: ArrayBufferView): Uint8Array {
    return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
}

function copiedView(view: ArrayBufferView): ArrayBufferView {
    const bytes = bytesOf(view).slice();
    if (view instanceof DataView) return new DataView(bytes.buffer);
    return new (view.constructor as ViewConstructor)(bytes.buffer);
}

export function recordedValue<T>(value: T): T {
    if (Array.isArray(value)) return value.map(recordedValue) as T;
    if (ArrayBuffer.isView(value)) return copiedView(value) as T;
    if (!isPlainObject(value)) return value;
    const copy: Record<string, unknown> = {};
    for (const key of Object.keys(value)) copy[key] = recordedValue(value[key]);
    return copy as T;
}

export function sameBytes(first: Uint8Array, second: Uint8Array): boolean {
    if (first === second) return true;
    const length = first.byteLength;
    if (length !== second.byteLength) return false;
    let index = 0;
    if (first.byteOffset % WORD_BYTES === 0 && second.byteOffset % WORD_BYTES === 0) {
        const wordCount = Math.floor(length / WORD_BYTES);
        const firstWords = new Uint32Array(first.buffer, first.byteOffset, wordCount);
        const secondWords = new Uint32Array(second.buffer, second.byteOffset, wordCount);
        for (let word = 0; word < wordCount; word++) if (firstWords[word] !== secondWords[word]) return false;
        index = wordCount * WORD_BYTES;
    }
    for (; index < length; index++) if (first[index] !== second[index]) return false;
    return true;
}

function sameArrays(first: readonly unknown[], second: unknown): boolean {
    if (!Array.isArray(second) || first.length !== second.length) return false;
    for (let index = 0; index < first.length; index++) if (!sameRecordedValue(first[index], second[index])) return false;
    return true;
}

function sameViews(first: ArrayBufferView, second: unknown): boolean {
    return ArrayBuffer.isView(second) && first.constructor === second.constructor && sameBytes(bytesOf(first), bytesOf(second));
}

function sameObjects(first: RecordedObject, second: RecordedObject): boolean {
    const keys = Object.keys(first);
    if (keys.length !== Object.keys(second).length) return false;
    for (const key of keys) if (!Object.hasOwn(second, key) || !sameRecordedValue(first[key], second[key])) return false;
    return true;
}

export function sameRecordedValue(first: unknown, second: unknown): boolean {
    if (Object.is(first, second)) return true;
    if (Array.isArray(first)) return sameArrays(first, second);
    if (ArrayBuffer.isView(first)) return sameViews(first, second);
    return isPlainObject(first) && isPlainObject(second) && sameObjects(first, second);
}
