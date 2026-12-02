import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import type {Entity} from "@jsengine/engine/core";
import {UiInteractable} from "@jsengine/engine/ui";
import {dataAssetText} from "../../model/dataAssetDrafts";
import {FakeSettingsWorld} from "../../model/fakeSettingsWorld";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {openFakeWorkspace} from "./appTestWorkspace";
import {FieldFormTestWorld, markerSchemas} from "./fieldFormTestHarness";
import * as settingsComponents from "./settingsComponents";
import {EditorAppSettingsSystem} from "./settingsPanel";
import {EditorAppSettingsPanel} from "./settingsPanelState";
import {EditorAppSettingsToolbarSystem} from "./settingsToolbar";

const TUNING = "Tuning";
const LEVEL = "Level";
const TUNING_FIELD = "tuning";
const TUNING_PATH = "assets/tuning.asset.json";
const FRESH_PATH = "assets/fresh.asset.json";
const SPEED = "speed";
const OPEN_BUTTON = 1;
const NEW_BUTTON = 2;
const SCREEN_WIDTH = 100;
const SCREEN_HEIGHT = 30;
const PROMPT_WAIT_STEPS = 10;

const worlds: FieldFormTestWorld[] = [];

afterEach(() => {
    for (const world of worlds.splice(0)) world.dispose();
});

async function levelSettings() {
    const app = new FieldFormTestWorld(new MemoryPlatform(), {
        panelName: "settingsPanel",
        schemas: markerSchemas(Object.values(settingsComponents)),
        systems: [EditorAppSettingsSystem, EditorAppSettingsToolbarSystem],
        screenWidth: SCREEN_WIDTH,
        screenHeight: SCREEN_HEIGHT,
    });
    worlds.push(app);
    const world = new FakeSettingsWorld();
    world.assetTypes.push({name: TUNING, fileSuffixes: [".asset.json"], builtInPaths: [], dataAsset: true});
    world.resourceSchemas.push({typeName: TUNING, fields: [{key: SPEED, kind: "number", nullable: false}]}, {typeName: LEVEL, fields: [{key: TUNING_FIELD, kind: "asset", assetType: TUNING}]});
    world.defaults.set(TUNING, {[SPEED]: 1});
    world.addResource(LEVEL, {[TUNING_FIELD]: {path: TUNING_PATH}});
    const files = new MemoryProjectTree();
    await files.write(TUNING_PATH, dataAssetText({type: TUNING}, {[SPEED]: 2}));
    openFakeWorkspace(app.project, world.client, files);
    await app.settle();
    await app.settle();
    const widgets = app.world.resources.getOrCreate(EditorAppSettingsPanel).form.bindingOf(LEVEL, TUNING_FIELD)!.drawer.widgets;
    return {app, world, files, widgets};
}

async function answeredPrompt(app: FieldFormTestWorld, answer: string): Promise<void> {
    for (let step = 0; step < PROMPT_WAIT_STEPS && app.project.prompts.pending.length === 0; step++) await app.settle();
    app.project.prompts.pending.shift()?.answer(answer);
    await app.settle();
    await app.settle();
}

describe("a data asset field's Open and New buttons", () => {
    test("Open shows the field's data asset in the Data Assets panel", async () => {
        const {app, widgets} = await levelSettings();
        const open: Entity = widgets[OPEN_BUTTON];
        expect(app.component(open, UiInteractable).disabled).toBe(false);
        await app.click(open);
        expect(app.project.workspace!.openedDataAsset).toBe(TUNING_PATH);
    });

    test("New asks for a path, creates the data asset with default values and assigns it to the field", async () => {
        const {app, world, files, widgets} = await levelSettings();
        await app.click(widgets[NEW_BUTTON]);
        await answeredPrompt(app, FRESH_PATH);
        expect(JSON.parse(files.text(FRESH_PATH)!).fields).toEqual({[SPEED]: 1});
        expect(world.resourceField(LEVEL, TUNING_FIELD)).toEqual({path: FRESH_PATH});
        expect(app.project.workspace!.openedDataAsset).toBe(FRESH_PATH);
    });
});
