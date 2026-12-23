import {mkdtempSync, rmSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {createProjectSchemaRegistry} from "../../engine/project/projectSchemas";
import {SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../engine/scene";
import {EDITOR_SCHEMAS} from "../../editor/world/editorSchemas";
import {writeFileUnder} from "../testing/projectFixture";
import {outdatedScenesIn, outdatedScenesWarnings} from "./outdatedScenes";

const CRATE = "prefabs/crate.prefab.json";
const LID_ID = 2;
const CRATE_IN_SCENE = 11, LID_IN_SCENE = 12;
const CURRENT_LID_HEIGHT = 3, OLD_LID_HEIGHT = 1;
const LISTED = [{entity: CRATE_IN_SCENE, id: 1}, {entity: LID_IN_SCENE, id: LID_ID}];
const LID_MOVED = `${LID_ID}/LocalPosition.xyz`;

function documentText(entities: readonly object[]): string {
    return JSON.stringify({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities});
}

function crate(rootId: number, lidId: number, lidHeight: number, prefabInstance: object): object[] {
    return [
        {id: rootId, name: "Crate", enabled: true, components: {LocalPosition: {xyz: [0, 0, 0]}, ...prefabInstance}},
        {id: lidId, name: "Lid", enabled: true, components: {LocalPosition: {xyz: [0, lidHeight, 0]}, Parent: {entity: rootId}}},
    ];
}

function sceneText(lidHeight: number, overrides: readonly string[], entities: readonly object[] = LISTED, sourcePath = CRATE): string {
    return documentText(crate(CRATE_IN_SCENE, LID_IN_SCENE, lidHeight, {PrefabInstance: {sourcePath, overrides, entities}}));
}

describe("scenes saved before their prefabs changed", () => {
    let folder = "";

    beforeEach(() => {
        folder = mkdtempSync(join(tmpdir(), "outdated-scenes-"));
    });

    afterEach(() => rmSync(folder, {recursive: true, force: true}));

    test("a scene or prefab whose instance shows an older prefab without an override is named, and no other", () => {
        writeFileUnder(folder, CRATE, documentText(crate(1, LID_ID, CURRENT_LID_HEIGHT, {})));
        writeFileUnder(folder, "scenes/current.scene.json", sceneText(CURRENT_LID_HEIGHT, []));
        writeFileUnder(folder, "scenes/overridden.scene.json", sceneText(OLD_LID_HEIGHT, [LID_MOVED]));
        writeFileUnder(folder, "scenes/unlisted.scene.json", sceneText(OLD_LID_HEIGHT, [], []));
        writeFileUnder(folder, "scenes/orphaned.scene.json", sceneText(OLD_LID_HEIGHT, [], LISTED, "prefabs/gone.prefab.json"));
        writeFileUnder(folder, "scenes/old.scene.json", sceneText(OLD_LID_HEIGHT, []));
        writeFileUnder(folder, "prefabs/room.prefab.json", sceneText(OLD_LID_HEIGHT, []));
        expect(outdatedScenesIn(folder, createProjectSchemaRegistry({hostSchemas: EDITOR_SCHEMAS, schemas: []}))).toEqual(["prefabs/room.prefab.json", "scenes/old.scene.json"]);
    });

    test("one warning names every such file, and without any there is none", () => {
        const [warning, ...more] = outdatedScenesWarnings(["scenes/old.scene.json", "scenes/older.scene.json"]);
        expect([warning.includes("scenes/old.scene.json, scenes/older.scene.json"), more, outdatedScenesWarnings([])]).toEqual([true, [], []]);
    });
});
