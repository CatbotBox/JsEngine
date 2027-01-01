import {formattedNumber, steppedNumber} from "../ui/fields/uiNumberValue";
import {formatHudText} from "../ui/text/hudText";
import {SettingKind} from "./settingComponents";
import type {SettingRow} from "./settingComponents";

export type SettingData = number | string | boolean | null;

const NO_TEXT = "";
const FIRST_CHOICE = 0;
const LAST_CHOICE = 1;

export function isSwitch(row: Readonly<SettingRow>): boolean {
    return row.kind === SettingKind.Flag || row.kind === SettingKind.Fullscreen || row.kind === SettingKind.KeepScreenOn;
}

export function settingHolds(row: Readonly<SettingRow>, value: unknown): value is SettingData {
    switch (row.kind) {
        case SettingKind.Number:
            return typeof value === "number";
        case SettingKind.Flag:
        case SettingKind.Fullscreen:
        case SettingKind.KeepScreenOn:
            return typeof value === "boolean";
        case SettingKind.Choice:
        case SettingKind.Text:
            return typeof value === "string";
        case SettingKind.OptionalInteger:
            return value === null || typeof value === "number";
    }
}

export function settingAllows(row: Readonly<SettingRow>, value: unknown): value is SettingData {
    if (!settingHolds(row, value)) return false;
    if (typeof value === "number") return value >= row.min && value <= row.max && (row.kind === SettingKind.Number || Number.isInteger(value));
    if (typeof value === "string") return row.kind === SettingKind.Choice ? row.choices.includes(value) : value.trim() !== NO_TEXT;
    return true;
}

export function steppedSetting(row: Readonly<SettingRow>, value: SettingData, steps: number): SettingData {
    if (isSwitch(row)) return value !== true;
    if (row.kind === SettingKind.Number) return steppedNumber(Number(value), steps, row);
    if (row.kind !== SettingKind.Choice) return value;
    const index = row.choices.indexOf(String(value)) + steps;
    return row.choices[Math.max(FIRST_CHOICE, Math.min(row.choices.length - LAST_CHOICE, index))] ?? value;
}

export function typedSetting(row: Readonly<SettingRow>, text: string): SettingData | undefined {
    const trimmed = text.trim(), whole = trimmed === NO_TEXT ? null : Number(trimmed);
    const typed = row.kind === SettingKind.OptionalInteger ? whole : trimmed;
    return settingAllows(row, typed) ? typed : undefined;
}

export function settingText(row: Readonly<SettingRow>, value: SettingData): string {
    if (typeof value === "boolean") return value ? row.onText : row.offText;
    if (value === null) return NO_TEXT;
    return formatHudText(row.format, {value: typeof value === "number" ? formattedNumber(value, row.decimals) : value});
}
