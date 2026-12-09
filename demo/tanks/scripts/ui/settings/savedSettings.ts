import type {World} from "@jsengine/engine/core";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {TanksConfig} from "../../../generated/config";
import {saveDataOf, tanksProgressOf} from "../../progress/progress";
import {SETTINGS_DOCUMENT} from "../../progress/saveDocuments";
import {TanksSettingKind} from "./settingsComponents";
import {writeSetting} from "./settingPath";
import type {SettingValue} from "./settingPath";

export const TANKS_CONFIG_NAME = "TanksConfig";

interface SettingRow {
    readonly kind: TanksSettingKind;
    readonly min: number;
    readonly max: number;
}

type SettingRowJson = Partial<Record<keyof SettingRow | "field", unknown>>;

const SETTING_COMPONENT = "TanksSetting";
const NO_LIMIT = 0;

export function rememberSetting(world: World, field: string, value: SettingValue): void {
    const settings = tanksProgressOf(world).settings;
    settings.set(field, value);
    saveDataOf(world).save(SETTINGS_DOCUMENT, settings);
}

export function forgetSettings(world: World): void {
    tanksProgressOf(world).settings.clear();
    saveDataOf(world).remove(SETTINGS_DOCUMENT);
}

function kindNamed(name: unknown): TanksSettingKind | undefined {
    return typeof name === "string" && Object.prototype.hasOwnProperty.call(TanksSettingKind, name) ? TanksSettingKind[name as keyof typeof TanksSettingKind] : undefined;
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
        rows.set(row.field, {kind, min: numberOr(row.min, NO_LIMIT), max: numberOr(row.max, NO_LIMIT)});
    }
    return rows;
}

function fits(row: SettingRow, value: unknown): value is SettingValue {
    if (row.kind === TanksSettingKind.Flag) return typeof value === "boolean";
    return typeof value === "number" && value >= row.min && value <= row.max;
}

export function applySavedSettings(world: World): void {
    const config = world.resources.get(TanksConfig), settings = tanksProgressOf(world).settings;
    const rows = settingRowsOf(config.menu.settingsPrefab);
    for (const [field, value] of [...settings]) {
        const row = rows.get(field);
        try {
            if (row === undefined || !fits(row, value)) throw new Error(`the settings menu cannot set ${JSON.stringify(value)} there`);
            writeSetting(config, field, TANKS_CONFIG_NAME, value);
        } catch (error) {
            settings.delete(field);
            console.warn(`Tanks ignores the saved setting "${field}": ${error instanceof Error ? error.message : String(error)}`);
        }
    }
}
