export type SettingValue = number | undefined;

const PATH_SEPARATOR = ".";
const DECIMAL_BASE = 10;
const NUMBER_FIELD = "number";
const TEXT_FIELD = "text";
const SWITCH_FIELD = "on/off";

type FieldHolder = Record<string, unknown>;

interface ResolvedField {
    readonly holder: FieldHolder;
    readonly key: string;
}

function isFieldHolder(value: unknown): value is FieldHolder {
    return typeof value === "object" && value !== null;
}

function isSettingValue(value: unknown): boolean {
    return value === undefined || value === null || typeof value === "number";
}

function isText(value: unknown): boolean {
    return typeof value === "string";
}

function isSwitch(value: unknown): boolean {
    return typeof value === "boolean";
}

function resolveField(root: object, path: string, rootName: string, holds: (value: unknown) => boolean, fieldKind: string): ResolvedField {
    const keys = path.split(PATH_SEPARATOR);
    const key = keys.pop()!;
    let holder: unknown = root;
    for (const step of keys) holder = isFieldHolder(holder) ? holder[step] : undefined;
    if (!isFieldHolder(holder) || !(key in holder) || !holds(holder[key])) {
        throw new Error(`"${path}" names no ${fieldKind} field of ${rootName}`);
    }
    return {holder, key};
}

export function readSetting(root: object, path: string, rootName: string): SettingValue {
    const {holder, key} = resolveField(root, path, rootName, isSettingValue, NUMBER_FIELD);
    const value = holder[key];
    return typeof value === "number" ? value : undefined;
}

export function writeSetting(root: object, path: string, rootName: string, value: SettingValue): void {
    const {holder, key} = resolveField(root, path, rootName, isSettingValue, NUMBER_FIELD);
    holder[key] = value;
}

export function readTextSetting(root: object, path: string, rootName: string): string {
    const {holder, key} = resolveField(root, path, rootName, isText, TEXT_FIELD);
    return holder[key] as string;
}

export function writeTextSetting(root: object, path: string, rootName: string, value: string): void {
    const {holder, key} = resolveField(root, path, rootName, isText, TEXT_FIELD);
    holder[key] = value;
}

export function readSwitchSetting(root: object, path: string, rootName: string): boolean {
    const {holder, key} = resolveField(root, path, rootName, isSwitch, SWITCH_FIELD);
    return holder[key] as boolean;
}

export function writeSwitchSetting(root: object, path: string, rootName: string, value: boolean): void {
    const {holder, key} = resolveField(root, path, rootName, isSwitch, SWITCH_FIELD);
    holder[key] = value;
}

export function roundToDecimals(value: number, decimals: number): number {
    const scale = DECIMAL_BASE ** decimals;
    return Math.round(value * scale) / scale;
}

export function clampedSetting(value: number, min: number, max: number, decimals: number): number {
    return Math.min(max, Math.max(min, roundToDecimals(value, decimals)));
}

export function steppedSetting(value: number, step: number, min: number, max: number, decimals: number): number {
    return clampedSetting(value + step, min, max, decimals);
}
