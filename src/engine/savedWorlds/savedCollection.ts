import {errorText} from "../debugging/errorText";
import type {SavedShape} from "../saveData/savedShapes";

export interface SavedCollection<T> {
    readonly name: string;
    readonly shape: SavedShape<T>;
}

const COLLECTION_NAME = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const RECORD_KEY = /^[\x21-\x7e]{1,200}$/;

export function savedCollection<T>(name: string, shape: SavedShape<T>): SavedCollection<T> {
    if (!COLLECTION_NAME.test(name)) throw new Error(`"${name}" can't name a saved collection: use 1-64 letters, digits, "_" or "-", starting with a letter`);
    return {name, shape};
}

export function requireRecordKey({name}: SavedCollection<unknown>, key: string): string {
    if (RECORD_KEY.test(key)) return key;
    throw new Error(`${JSON.stringify(key)} can't be a key in the saved collection "${name}": use 1-200 letters, digits and signs, without spaces`);
}

export function recordPlace(collection: string, key: string): string {
    return `${collection} "${key}"`;
}

export function savedValueOf<T>({name, shape}: SavedCollection<T>, key: string, text: string): T {
    return shape.read(JSON.parse(text), recordPlace(name, key));
}

export function savedTextOf<T>(collection: SavedCollection<T>, key: string, value: T, knownTextOrNone: string | undefined): string {
    const text = JSON.stringify(collection.shape.write(value)) as string | undefined;
    if (text !== undefined && text === knownTextOrNone) return text;
    try {
        if (text === undefined) throw new Error("it has no value");
        savedValueOf(collection, key, text);
        return text;
    } catch (error) {
        throw new Error(`${recordPlace(collection.name, key)} can't be saved, because it couldn't be loaded again: ${errorText(error)}`);
    }
}
