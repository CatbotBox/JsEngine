import type {World} from "@jsengine/engine/core";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {SwarmSettingKind} from "./settingsComponents";
import {SwarmConfig} from "../../../generated/config";
import {SETTINGS_DOCUMENT} from "../../progress/saveDocuments";
import type {SavedSetting} from "../../progress/saveDocuments";
import {readFlagSetting, readSetting, readTextSetting, writeFlagSetting, writeSetting, writeTextSetting} from "./settingPath";
import {saveDataOf, SwarmProgress, swarmProgressOf} from "../../progress/progress";

interface SettingRow {
    readonly kind: SwarmSettingKind;
    readonly min: number;
    readonly max: number;
    readonly toggledOnValue: number;
    readonly choices: readonly string[];
    readonly makesRunCustom: boolean;
}

type SettingRowJson = Partial<Record<keyof SettingRow | "field", unknown>>;

const CONFIG_NAME = "SwarmConfig";
const SETTING_COMPONENT = "SwarmSetting";
const NO_CHOICES: readonly string[] = [];
const NO_LIMIT = 0;

export function rememberSetting(world: World, field: string, value: number | string | boolean | undefined): void {
    const settings = swarmProgressOf(world).settings;
    settings.set(field, value ?? null);
    saveDataOf(world).save(SETTINGS_DOCUMENT, settings);
}

export function forgetSettings(world: World): void {
    swarmProgressOf(world).settings.clear();
    saveDataOf(world).remove(SETTINGS_DOCUMENT);
}

function kindNamed(name: unknown): SwarmSettingKind | undefined {
    return typeof name === "string" && Object.prototype.hasOwnProperty.call(SwarmSettingKind, name) ? SwarmSettingKind[name as keyof typeof SwarmSettingKind] : undefined;
}

function numberOr(value: unknown, fallback: number): number {
    return typeof value === "number" ? value : fallback;
}

function settingRowsOf(prefab: PrefabAsset | undefined): Map<string, SettingRow> {
    const rows = new Map<string, SettingRow>();
    for (const entity of prefab?.document.entities ?? []) {
        const row = entity.components[SETTING_COMPONENT] as SettingRowJson | undefined;
        const kind = kindNamed(row?.kind);
        if (row === undefined || typeof row.field !== "string" || kind === undefined) continue;
        const choices = Array.isArray(row.choices) ? row.choices.filter(choice => typeof choice === "string") : NO_CHOICES;
        const makesRunCustom = row.makesRunCustom === true;
        rows.set(row.field, {kind, min: numberOr(row.min, NO_LIMIT), max: numberOr(row.max, NO_LIMIT), toggledOnValue: numberOr(row.toggledOnValue, NO_LIMIT), choices, makesRunCustom});
    }
    return rows;
}

function within(row: SettingRow, value: SavedSetting): boolean {
    return typeof value === "number" && value >= row.min && value <= row.max;
}

function fits(row: SettingRow, value: SavedSetting): boolean {
    switch (row.kind) {
        case SwarmSettingKind.Text:
            return typeof value === "string" && value.trim().length > 0;
        case SwarmSettingKind.Choice:
            return typeof value === "string" && row.choices.includes(value);
        case SwarmSettingKind.Number:
            return within(row, value);
        case SwarmSettingKind.OptionalInteger:
            return value === null || (Number.isInteger(value) && within(row, value));
        case SwarmSettingKind.Toggle:
            return value === null || value === row.toggledOnValue;
        case SwarmSettingKind.Flag:
            return typeof value === "boolean";
    }
}

function applySetting(config: SwarmConfig, field: string, value: SavedSetting): void {
    if (typeof value === "string") writeTextSetting(config, field, CONFIG_NAME, value);
    else if (typeof value === "boolean") writeFlagSetting(config, field, CONFIG_NAME, value);
    else writeSetting(config, field, CONFIG_NAME, value ?? undefined);
}

function currentSetting(config: SwarmConfig, field: string, kind: SwarmSettingKind): SavedSetting {
    switch (kind) {
        case SwarmSettingKind.Text:
        case SwarmSettingKind.Choice:
            return readTextSetting(config, field, CONFIG_NAME);
        case SwarmSettingKind.Flag:
            return readFlagSetting(config, field, CONFIG_NAME);
        default:
            return readSetting(config, field, CONFIG_NAME) ?? null;
    }
}

export function runSettingsOf(config: SwarmConfig): Map<string, SavedSetting> {
    const settings = new Map<string, SavedSetting>();
    for (const [field, row] of settingRowsOf(config.menu.settingsPrefab)) {
        if (row.makesRunCustom) settings.set(field, currentSetting(config, field, row.kind));
    }
    return settings;
}

export function runSettingsAreCustom(world: World): boolean {
    const shipped = world.resources.tryGet(SwarmProgress)?.shippedRunSettings;
    if (shipped === undefined) return false;
    const current = runSettingsOf(world.resources.get(SwarmConfig));
    for (const [field, value] of shipped) {
        if (current.get(field) !== value) return true;
    }
    return false;
}

export function applySavedSettings(world: World): void {
    const config = world.resources.get(SwarmConfig), settings = swarmProgressOf(world).settings;
    const rows = settingRowsOf(config.menu.settingsPrefab);
    for (const [field, value] of [...settings]) {
        const row = rows.get(field);
        try {
            if (row === undefined || !fits(row, value)) throw new Error(`the settings menu cannot set ${JSON.stringify(value)} there`);
            applySetting(config, field, value);
        } catch (error) {
            settings.delete(field);
            console.warn(`Swarm ignores the saved setting "${field}": ${error instanceof Error ? error.message : String(error)}`);
        }
    }
}
