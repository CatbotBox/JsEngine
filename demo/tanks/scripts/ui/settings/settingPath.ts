export type SettingValue = number | boolean;

const PATH_SEPARATOR = ".";

type FieldHolder = Record<string, unknown>;

interface ResolvedField {
    readonly holder: FieldHolder;
    readonly key: string;
}

function isFieldHolder(value: unknown): value is FieldHolder {
    return typeof value === "object" && value !== null;
}

function isSettingValue(value: unknown): value is SettingValue {
    return typeof value === "number" || typeof value === "boolean";
}

function resolveField(root: object, path: string, rootName: string): ResolvedField {
    const keys = path.split(PATH_SEPARATOR);
    const key = keys.pop()!;
    let holder: unknown = root;
    for (const step of keys) holder = isFieldHolder(holder) ? holder[step] : undefined;
    if (!isFieldHolder(holder) || !(key in holder) || !isSettingValue(holder[key])) {
        throw new Error(`"${path}" names no number or on/off field of ${rootName}`);
    }
    return {holder, key};
}

export function readSetting(root: object, path: string, rootName: string): SettingValue {
    const {holder, key} = resolveField(root, path, rootName);
    return holder[key] as SettingValue;
}

export function writeSetting(root: object, path: string, rootName: string, value: SettingValue): void {
    const {holder, key} = resolveField(root, path, rootName);
    if (typeof holder[key] !== typeof value) throw new Error(`"${path}" of ${rootName} holds a ${typeof holder[key]}, not a ${typeof value}`);
    holder[key] = value;
}
