import {formattedNumber, NO_DROPDOWN_SELECTION} from "@jsengine/engine/ui";
import {SwarmSettingKind} from "./settingsComponents";
import type {SwarmSetting} from "./settingsComponents";

export type ShownSetting = number | string | boolean | undefined;

export interface ParsedSetting {
    readonly valid: boolean;
    readonly value: ShownSetting;
}

const EMPTY_TEXT = "";
const INVALID: ParsedSetting = {valid: false, value: undefined};
const UNSET: ParsedSetting = {valid: true, value: undefined};

export function formatSetting(setting: Readonly<SwarmSetting>, value: number | string | undefined): string {
    if (typeof value === "string") return value;
    return value === undefined ? EMPTY_TEXT : formattedNumber(value, setting.decimals);
}

export function settingIsOn(value: ShownSetting): boolean {
    return typeof value === "boolean" ? value : value !== undefined;
}

export function toggledSetting(setting: Readonly<SwarmSetting>, on: boolean): ShownSetting {
    if (setting.kind === SwarmSettingKind.Flag) return on;
    return on ? setting.toggledOnValue : undefined;
}

export function choiceIndexOf(setting: Readonly<SwarmSetting>, value: ShownSetting): number {
    return typeof value === "string" ? setting.choices.indexOf(value) : NO_DROPDOWN_SELECTION;
}

export function chosenSetting(setting: Readonly<SwarmSetting>, index: number): string | undefined {
    return setting.choices[index];
}

function parsedOptionalInteger(setting: Readonly<SwarmSetting>, text: string): ParsedSetting {
    if (text.length === 0) return UNSET;
    const parsed = Number(text);
    const fits = Number.isInteger(parsed) && parsed >= setting.min && parsed <= setting.max;
    return fits ? {valid: true, value: parsed} : INVALID;
}

export function parsedSetting(setting: Readonly<SwarmSetting>, text: string): ParsedSetting {
    const trimmed = text.trim();
    switch (setting.kind) {
        case SwarmSettingKind.Text:
            return trimmed.length === 0 ? INVALID : {valid: true, value: trimmed};
        case SwarmSettingKind.OptionalInteger:
            return parsedOptionalInteger(setting, trimmed);
        default:
            return INVALID;
    }
}
