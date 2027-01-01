import {Resource} from "../core";
import type {World} from "../core";
import {Input} from "../input/input";
import {inputMapOf} from "../input/inputMapDefinitions";
import {GamepadButton} from "../input/gamepadButton";
import {Key} from "../input/key";
import {MemorySaveDataStore} from "../saveData/memorySaveDataStore";
import {SaveData} from "../saveData/saveData";
import {saveDocumentText} from "../saveData/saveDocument";
import {resourceSchema, structFields} from "../scene/componentSchemaBuilder";
import {dataAssetsOf} from "../scene/dataAssets";
import {PrefabAsset} from "../scene/prefabAsset";
import type {SceneEntityRecord, SceneFieldValues} from "../scene/sceneDocument";
import {engineRegistry} from "../testing/engineRegistry";
import {MemoryFileSource} from "../testing/memoryPlatform";
import {dataAssetText, sceneOf} from "../testing/sceneDocuments";
import {SETTINGS_DOCUMENT, useGameSettings} from "./gameSettings";
import type {SettingData} from "./settingRules";

const TUNING_PATH = "tuning.asset.json";
const MENU = 1;
const NO_WIDGET: SceneFieldValues = {};

export const SHIPPED_VOLUME = 0.5;
export const LOUDEST = 1;

class Display {
    public fullscreen = true;
    public keepScreenOn = true;
}

export class Tuning extends Resource {
    public static readonly schema = resourceSchema(Tuning, "Tuning").number("volume").boolean("shake").string("glyphs").string("pilot").nullableInteger("seed").integer("lives")
        .struct("display", structFields<Display>().boolean("fullscreen").boolean("keepScreenOn").build(), {typeName: "Display", create: () => new Display()}).build();

    public volume = SHIPPED_VOLUME;
    public shake = true;
    public glyphs = "pixel";
    public pilot = "ACE";
    public seed: number | undefined = undefined;
    public lives = 3;
    public display = new Display();
}

const ROWS: readonly (readonly [row: SceneFieldValues, widget: SceneEntityRecord["components"]])[] = [
    [{field: "volume", kind: "Number", step: 0.25, min: 0, max: LOUDEST, decimals: 2, format: "x{value}"}, {UiText: {}, UiSlider: NO_WIDGET}],
    [{field: "shake", kind: "Flag", onText: "Full", offText: "Off"}, {UiText: {}, UiToggle: NO_WIDGET}],
    [{field: "glyphs", kind: "Choice", choices: ["pixel", "smooth"]}, {UiText: {}, UiDropdown: {options: ["blocky", "smooth"]}}],
    [{field: "pilot", kind: "Text"}, {UiTextField: NO_WIDGET}],
    [{field: "seed", kind: "OptionalInteger", max: 99}, {UiTextField: NO_WIDGET}],
    [{field: "lives", kind: "Number", min: 1, max: 9}, {UiTextField: NO_WIDGET, UiNumberField: NO_WIDGET}],
    [{field: "display.fullscreen", kind: "Fullscreen"}, {UiText: {}, UiToggle: NO_WIDGET}],
    [{field: "display.keepScreenOn", kind: "KeepScreenOn"}, {UiText: {}, UiToggle: NO_WIDGET}],
];

function rowEntities([row, widget]: typeof ROWS[number], index: number): Partial<SceneEntityRecord>[] {
    const field = String(row.field), entitiesPerRow = 3, parent = {entity: MENU + 1 + index * entitiesPerRow};
    return [
        {name: field, components: {Parent: {entity: MENU}, UiLayout: {direction: "row"}, SettingRow: row}},
        {name: `${field}.label`, components: {Parent: parent, UiText: {text: field}, UiButton: {}}},
        {name: `${field}.value`, components: {Parent: parent, ...widget, SettingValue: {}}},
    ];
}

export function settingsMenuPrefab(): PrefabAsset {
    return new PrefabAsset("settings.prefab.json", sceneOf({name: "menu", components: {UiLayout: {direction: "column"}}}, ...ROWS.flatMap(rowEntities)));
}

export const SETTINGS_KEYS = inputMapOf({
    navigateUp: {keys: [Key.Up]}, navigateDown: {keys: [Key.Down]}, navigateLeft: {keys: [Key.Left]}, navigateRight: {keys: [Key.Right], gamepadButtons: [GamepadButton.DPadRight]},
    menuConfirm: {keys: [Key.Enter]}, menuBack: {keys: [Key.Escape]}, pause: {keys: [Key.P]},
});

export function startWithSettings(world: World, saved: Readonly<Record<string, SettingData>> = {}): Tuning {
    const registry = engineRegistry();
    registry.registerResourceClasses([Tuning]);
    const files = new MemoryFileSource({[TUNING_PATH]: dataAssetText("Tuning", {})});
    const tuning = world.resources.insert(dataAssetsOf(world, registry, {files, inflate: world.platform.inflate}).load(TUNING_PATH, Tuning));
    world.resources.insert(new SaveData(new MemorySaveDataStore(), new Map([[SETTINGS_DOCUMENT.key, saveDocumentText(SETTINGS_DOCUMENT.version, saved)]])));
    world.resources.insert(SETTINGS_KEYS);
    world.resources.getOrCreate(Input);
    useGameSettings(world, tuning, settingsMenuPrefab());
    return tuning;
}

export function savedSettingsIn(world: World): Record<string, unknown> {
    return Object.fromEntries(world.resources.get(SaveData).load(SETTINGS_DOCUMENT));
}
