import {Resource} from "../core";
import type {World} from "../core";
import {SaveData} from "../saveData/saveData";
import type {SaveDocument} from "../saveData/saveDocument";
import {reloadDataAsset} from "../scene/dataAssets";
import type {PrefabAsset} from "../scene/prefabAsset";
import {SettingKind, SettingRow} from "./settingComponents";
import {readSettingField, writeSettingField} from "./settingFields";
import {settingAllows} from "./settingRules";
import type {SettingData} from "./settingRules";

const ROW_COMPONENT = "SettingRow";
const FIRST_VERSION = 1;

type SavedSettings = Map<string, unknown>;

function savedSettingsOf(data: unknown): SavedSettings | undefined {
    return typeof data === "object" && data !== null && !Array.isArray(data) ? new Map(Object.entries(data)) : undefined;
}

export const SETTINGS_DOCUMENT: SaveDocument<SavedSettings> = {
    key: "settings",
    version: FIRST_VERSION,
    fallback: () => new Map(),
    read: savedSettingsOf,
    write: settings => Object.fromEntries(settings),
};

export class GameSettings extends Resource {
    public readonly saved: SavedSettings = new Map();
    public readonly shipped: ReadonlyMap<string, SettingData>;

    public constructor(public readonly target: Resource, public readonly rows: ReadonlyMap<string, Readonly<SettingRow>>) {
        super();
        this.shipped = new Map([...rows.values()].map(row => [row.field, readSettingField(target, row)]));
    }

    public rowOf(field: string): Readonly<SettingRow> {
        const row = this.rows.get(field);
        if (row === undefined) throw new Error(`The settings menu that useGameSettings was given has no SettingRow for "${field}"`);
        return row;
    }
}

function rowsOf(menuPrefab: PrefabAsset): Map<string, SettingRow> {
    const rows = new Map<string, SettingRow>();
    for (const {components} of menuPrefab.document.entities) {
        const saved = components[ROW_COMPONENT];
        if (saved === undefined) continue;
        const row = Object.assign(new SettingRow(), saved, {kind: SettingKind[saved.kind as keyof typeof SettingKind] ?? SettingKind.Number});
        rows.set(row.field, row);
    }
    return rows;
}

function gameSettingsOf(world: World): GameSettings {
    const settings = world.resources.tryGet(GameSettings);
    if (settings === undefined) throw new Error("This world has no settings to show or change: call useGameSettings(world, target, menuPrefab) when the game starts");
    return settings;
}

export function useGameSettings(world: World, target: Resource, menuPrefab: PrefabAsset): void {
    const settings = world.resources.insert(new GameSettings(target, rowsOf(menuPrefab)));
    for (const [field, value] of world.resources.getOrCreate(SaveData).load(SETTINGS_DOCUMENT)) {
        const row = settings.rows.get(field);
        if (row === undefined || !settingAllows(row, value)) {
            console.warn(`Ignored the saved setting "${field}": the settings menu can't set it to ${JSON.stringify(value)}`);
            continue;
        }
        writeSettingField(target, row, value);
        settings.saved.set(field, value);
    }
}

export function settingValueOf(world: World, field: string): SettingData {
    const settings = gameSettingsOf(world);
    return readSettingField(settings.target, settings.rowOf(field));
}

export function isSettingChanged(world: World, field: string): boolean {
    return settingValueOf(world, field) !== gameSettingsOf(world).shipped.get(field);
}

export function writeUnsavedSetting(world: World, field: string, value: SettingData): void {
    const settings = gameSettingsOf(world);
    writeSettingField(settings.target, settings.rowOf(field), value);
}

export function changeSetting(world: World, field: string, value: SettingData): boolean {
    if (settingValueOf(world, field) === value) return false;
    writeUnsavedSetting(world, field, value);
    const {saved} = gameSettingsOf(world);
    saved.set(field, value);
    world.resources.getOrCreate(SaveData).save(SETTINGS_DOCUMENT, saved);
    return true;
}

export function resetGameSettings(world: World): void {
    const settings = gameSettingsOf(world);
    settings.saved.clear();
    world.resources.getOrCreate(SaveData).remove(SETTINGS_DOCUMENT);
    reloadDataAsset(world, settings.target);
}
