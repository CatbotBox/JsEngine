import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {Key} from "@jsengine/engine/input";
import {UiFoldout, UiInteractable, UiPicker, UiText} from "@jsengine/engine/ui";
import {FakeSettingsWorld} from "../../model/fakeSettingsWorld";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {openFakeWorkspace} from "./appTestWorkspace";
import {FieldFormTestWorld, markerSchemas} from "./fieldFormTestHarness";
import * as settingsComponents from "./settingsComponents";
import {EditorAppSettingsSystem} from "./settingsPanel";
import {EditorAppSettingsPanel} from "./settingsPanelState";
import {EditorAppSettingsToolbarSystem} from "./settingsToolbar";

const TUNING = "Tuning";
const SCORE = "Score";
const GRAVITY = "Gravity";
const TUNING_PATH = "assets/tuning.asset.json";
const SPEED = "speed";
const NUMBER_FIELD = {key: SPEED, kind: "number" as const, nullable: false};
const SCREEN_WIDTH = 80;
const SCREEN_HEIGHT = 30;

const worlds: FieldFormTestWorld[] = [];

afterEach(() => {
    for (const world of worlds.splice(0)) world.dispose();
});

async function opened() {
    const app = new FieldFormTestWorld(new MemoryPlatform(), {
        panelName: "settingsPanel",
        schemas: markerSchemas(Object.values(settingsComponents)),
        systems: [EditorAppSettingsSystem, EditorAppSettingsToolbarSystem],
        screenWidth: SCREEN_WIDTH,
        screenHeight: SCREEN_HEIGHT,
    });
    worlds.push(app);
    const world = new FakeSettingsWorld();
    world.resourceSchemas.push({typeName: TUNING, fields: [NUMBER_FIELD]}, {typeName: SCORE, fields: [NUMBER_FIELD]}, {typeName: GRAVITY, fields: [NUMBER_FIELD]});
    world.defaults.set(GRAVITY, {[SPEED]: 9});
    world.addResource(TUNING, {[SPEED]: 2}, TUNING_PATH);
    world.addResource(SCORE, {[SPEED]: 1});
    openFakeWorkspace(app.project, world.client, new MemoryProjectTree());
    await app.settle();
    await app.settle();
    const panel = app.world.resources.getOrCreate(EditorAppSettingsPanel);
    return {app, world, panel, workspace: app.project.workspace!};
}

function foldoutLabels(app: FieldFormTestWorld, panel: EditorAppSettingsPanel): string[] {
    return panel.foldouts.map(foldout => app.component(foldout, UiFoldout).label);
}

describe("the editor app's Settings panel", () => {
    test("shows a foldout per world resource with where it is saved, built from the Inspector's drawers", async () => {
        const {app, panel} = await opened();
        expect(foldoutLabels(app, panel)).toEqual([TUNING, SCORE]);
        const texts = (typeName: string) => {
            const trailing = panel.trailing.get(typeName)!;
            return [app.component(trailing.source, UiText).text, app.component(trailing.badge, UiText).text, app.component(trailing.remove, UiInteractable).disabled];
        };
        expect(texts(TUNING)).toEqual([TUNING_PATH, "data asset", true]);
        expect(texts(SCORE)).toEqual(["", "scene", false]);
        expect(panel.form.valuesOf(SCORE, SPEED)).toEqual([1]);
        expect(app.world.entityManager.isEnabled(app.entity("settingsEmpty"))).toBe(false);
    });

    test("a typed value is written to the resource as one undo step, and undo shows the old value again", async () => {
        const {app, world, panel, workspace} = await opened();
        await app.typeAndSubmit(app.widgetOf(panel.form.bindingOf(SCORE, SPEED)), "4");
        await app.settle();
        expect(world.resourceField(SCORE, SPEED)).toBe(4);
        expect(workspace.undo.undoLabel).toBe(`Edit ${SCORE}.${SPEED}`);
        await workspace.undoLast();
        await app.settle();
        await app.settle();
        expect(world.resourceField(SCORE, SPEED)).toBe(1);
        expect(panel.form.valuesOf(SCORE, SPEED)).toEqual([1]);
    });

    test("Remove takes a scene resource out of the world and Add Resource puts a registered one in", async () => {
        const {app, world, panel} = await opened();
        await app.click(panel.trailing.get(SCORE)!.remove);
        await app.settle();
        await app.settle();
        expect(world.holdsResource(SCORE)).toBe(false);
        expect(foldoutLabels(app, panel)).toEqual([TUNING]);
        const add = app.entity("settingsAdd");
        await app.click(add);
        await app.settle();
        expect(app.component(add, UiPicker).items.map(item => item.label)).toEqual([GRAVITY, SCORE]);
        await app.frame({type: "text", text: GRAVITY});
        await app.press(Key.Enter);
        await app.settle();
        await app.settle();
        expect(world.resourceField(GRAVITY, SPEED)).toBe(9);
        expect(foldoutLabels(app, panel)).toEqual([TUNING, GRAVITY]);
    });

    test("while the game runs everything is live and resources cannot be added or removed", async () => {
        const {app, panel, workspace} = await opened();
        workspace.mode = "play";
        await app.settle();
        expect(app.component(panel.trailing.get(SCORE)!.badge, UiText).text).toBe("live");
        expect(app.component(panel.trailing.get(SCORE)!.remove, UiInteractable).disabled).toBe(true);
        expect(app.component(app.entity("settingsAdd"), UiInteractable).disabled).toBe(true);
    });
});
