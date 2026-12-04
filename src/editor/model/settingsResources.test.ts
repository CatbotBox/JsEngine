import {ENGINE_COMPONENT_CATEGORIES} from "../../engine/scene/componentCategories";
import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {editorSessionOf} from "./editorSession";
import {EditorWorkspace} from "./editorWorkspace";
import {memoryWorkspaceServices} from "./editorWorkspaceTestHarness";
import {FakeSettingsWorld} from "./fakeSettingsWorld";
import {MemoryProjectTree} from "./memoryProjectTree";
import {resourceLookOf, settingsPollIntervalMs, settingsToolbarLookOf} from "./settingsLooks";
import {SettingsResources} from "./settingsResources";

const PROJECT = {name: "Settings fixture", startScene: null};
const NO_EVENTS = {onEvent: () => () => undefined};
const TUNING = "Tuning";
const SCORE = "Score";
const HIDDEN = "EditorCamera";
const UNPLACED = "Gravity";
const TUNING_PATH = "assets/tuning.asset.json";
const SPEED = "speed";
const NUMBER_FIELD = {key: SPEED, kind: "number" as const, nullable: false};

const workspaces: EditorWorkspace[] = [];

afterEach(() => {
    for (const workspace of workspaces.splice(0)) workspace.stop();
});

async function settings() {
    const world = new FakeSettingsWorld();
    world.resourceSchemas.push({typeName: TUNING, fields: [NUMBER_FIELD]}, {typeName: SCORE, fields: [NUMBER_FIELD]}, {typeName: HIDDEN, fields: [], category: ENGINE_COMPONENT_CATEGORIES.scene}, {typeName: UNPLACED, fields: [NUMBER_FIELD]});
    world.addResource(TUNING, {[SPEED]: 2}, TUNING_PATH);
    world.addResource(SCORE, {[SPEED]: 1});
    world.addResource(HIDDEN, {});
    const workspace = new EditorWorkspace(editorSessionOf({client: world.client, events: NO_EVENTS}, {files: new MemoryProjectTree(), project: PROJECT}), memoryWorkspaceServices());
    workspaces.push(workspace);
    await workspace.loadSchemas();
    return {world, workspace, resources: new SettingsResources(workspace)};
}

describe("settings resources", () => {
    test("read lists the shown resources with their fields and where they come from", async () => {
        const {resources} = await settings();
        const read = await resources.read();
        expect(read?.map(details => [details.typeName, details.dataAssetPath, details.fields[SPEED]])).toEqual([[TUNING, TUNING_PATH, 2], [SCORE, null, 1]]);
    });

    test("a read that an edit overtook is dropped, and addable types skip present and hidden ones", async () => {
        const {world, resources} = await settings();
        const reading = resources.read();
        await resources.setField(SCORE, SPEED, 5, undefined);
        expect(await reading).toBeUndefined();
        expect(world.resourceField(SCORE, SPEED)).toBe(5);
        expect(await resources.addableTypeNames()).toEqual([UNPLACED]);
        expect(await resources.add(UNPLACED)).toBe(true);
        expect(world.holdsResource(UNPLACED)).toBe(true);
        expect(await resources.remove(UNPLACED)).toBe(true);
        expect(world.holdsResource(UNPLACED)).toBe(false);
    });

    test("following the state asks for a refresh when the history moves or the mode changes", async () => {
        const {workspace, resources} = await settings();
        expect(resources.followState()).toEqual({refresh: true, modeChanged: true});
        expect(resources.followState()).toEqual({refresh: false, modeChanged: false});
        await resources.setField(SCORE, SPEED, 3, undefined);
        expect(resources.followState()).toEqual({refresh: true, modeChanged: false});
        workspace.mode = "play";
        expect(resources.followState()).toEqual({refresh: true, modeChanged: true});
    });
});

describe("settings looks", () => {
    test("a scene resource can be removed while editing; a data asset one names its file; everything is live in play", () => {
        expect([resourceLookOf(SCORE, null, "edit").badge, resourceLookOf(SCORE, null, "edit").removable]).toEqual(["scene", true]);
        const fromFile = resourceLookOf(TUNING, TUNING_PATH, "edit");
        expect([fromFile.badge, fromFile.removable, fromFile.source, fromFile.removeTitle.includes(TUNING_PATH)]).toEqual(["data asset", false, TUNING_PATH, true]);
        const live = resourceLookOf(SCORE, null, "play");
        expect([live.badge, live.live, live.removable]).toEqual(["live", true, false]);
    });

    test("the toolbar and the poll follow the mode", () => {
        expect(settingsToolbarLookOf("edit").addEnabled).toBe(true);
        expect(settingsToolbarLookOf("paused").addEnabled).toBe(false);
        expect(settingsPollIntervalMs("play")).toBeLessThan(settingsPollIntervalMs("edit"));
    });
});
