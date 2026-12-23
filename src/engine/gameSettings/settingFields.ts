import type {Resource} from "../core";
import type {SettingRow} from "./settingComponents";
import {settingHolds} from "./settingRules";
import type {SettingData} from "./settingRules";

const PATH_SEPARATOR = ".";

type FieldHolder = Record<string, unknown>;

interface FoundField {
    readonly holder: FieldHolder;
    readonly key: string;
}

function isFieldHolder(value: unknown): value is FieldHolder {
    return typeof value === "object" && value !== null;
}

function fieldOf(target: Resource, path: string): FoundField | undefined {
    const keys = path.split(PATH_SEPARATOR), key = keys.pop()!;
    let holder: unknown = target;
    for (const step of keys) holder = isFieldHolder(holder) ? holder[step] : undefined;
    return isFieldHolder(holder) && key in holder ? {holder, key} : undefined;
}

export function readSettingField(target: Resource, row: Readonly<SettingRow>): SettingData {
    const found = fieldOf(target, row.field), value = found?.holder[found.key] ?? null;
    if (found === undefined || !settingHolds(row, value)) throw new Error(`"${row.field}" names no ${row.kind} setting of ${target.constructor.name}`);
    return value;
}

export function writeSettingField(target: Resource, row: Readonly<SettingRow>, value: SettingData): void {
    const {holder, key} = fieldOf(target, row.field)!;
    holder[key] = value ?? undefined;
}
