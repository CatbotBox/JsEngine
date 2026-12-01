import {describe, expect, test} from "../testing/harness";
import {migrateSceneJson, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "./sceneDocument";
import type {SceneJsonObject} from "./sceneDocument";

const SCENE_PATH = "scenes/main.scene.json";
const LOOP_SETTINGS = "LoopSettings";
const RENDER_SETTINGS = "RenderSettings";
const PASS_SETTINGS = "PassSettings";
const MOVED_TYPE_NAMES = [LOOP_SETTINGS, RENDER_SETTINGS, PASS_SETTINGS];
const TICK_RATE = 60;
const LOD_BIAS = 2;
const SUPERSAMPLE = 4;
const SETTINGS_ID = 1;
const CAMERA_ID = 2;
const HOLDER_ID = 3;
const CHILD_ID = 4;
const UNNAMED_ID = 5;

function sceneJson(entities: SceneJsonObject[], resources?: SceneJsonObject): SceneJsonObject {
    const document: SceneJsonObject = {format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities};
    if (resources !== undefined) document.resources = resources;
    return document;
}

function entityJson(id: number, name: string | null, components: SceneJsonObject): SceneJsonObject {
    return {id, name, enabled: true, components};
}

const LOOP_FIELDS = {simulationTickRate: TICK_RATE};
const RENDER_FIELDS = {lodBias: LOD_BIAS};
const PASS_FIELDS = {supersample: SUPERSAMPLE};
const CAMERA = entityJson(CAMERA_ID, "camera", {Camera: {}, [RENDER_SETTINGS]: RENDER_FIELDS});
const HOLDER = entityJson(HOLDER_ID, "holder", {[PASS_SETTINGS]: PASS_FIELDS});
const CHILD = entityJson(CHILD_ID, "child", {Parent: {entity: HOLDER_ID}, LocalPosition: {}});

const FIXTURE = sceneJson([
    entityJson(SETTINGS_ID, "settings", {[LOOP_SETTINGS]: LOOP_FIELDS, LocalToWorld: {}, SceneInstance: {}}),
    CAMERA,
    HOLDER,
    CHILD,
], {Gravity: {y: -1}});

describe("scene document components moved to resources", () => {
    test("each listed component moves into resources, an emptied entity drops, entities with other components or children stay", () => {
        expect(migrateSceneJson(FIXTURE, SCENE_PATH, MOVED_TYPE_NAMES)).toEqual(sceneJson([
            entityJson(CAMERA_ID, "camera", {Camera: {}}),
            entityJson(HOLDER_ID, "holder", {}),
            CHILD,
        ], {Gravity: {y: -1}, [LOOP_SETTINGS]: LOOP_FIELDS, [RENDER_SETTINGS]: RENDER_FIELDS, [PASS_SETTINGS]: PASS_FIELDS}));
    });

    test("a document without a resources block gets one, and the pass changes nothing on a second run", () => {
        const migrated = migrateSceneJson(sceneJson([CAMERA]), SCENE_PATH, MOVED_TYPE_NAMES);
        expect(migrated.resources).toEqual({[RENDER_SETTINGS]: RENDER_FIELDS});
        expect(migrateSceneJson(migrated, SCENE_PATH, MOVED_TYPE_NAMES)).toBe(migrated);
    });

    test("a listed component on two entities throws naming the type and both entities", () => {
        const twice = sceneJson([CAMERA, entityJson(UNNAMED_ID, null, {[RENDER_SETTINGS]: RENDER_FIELDS})]);
        expect(() => migrateSceneJson(twice, SCENE_PATH, MOVED_TYPE_NAMES))
            .toThrow(`Scene document "${SCENE_PATH}": ${RENDER_SETTINGS} is now a resource, so only one entity may have it, but entity "camera" and entity ${UNNAMED_ID} both do`);
    });

    test("a listed component that resources already has throws naming the type and the entity", () => {
        const both = sceneJson([CAMERA], {[RENDER_SETTINGS]: RENDER_FIELDS});
        expect(() => migrateSceneJson(both, SCENE_PATH, MOVED_TYPE_NAMES))
            .toThrow(`Scene document "${SCENE_PATH}": ${RENDER_SETTINGS} is now a resource, but resources already has ${RENDER_SETTINGS} and entity "camera" has it as a component`);
    });

    test("an empty table leaves the document untouched", () => {
        expect(migrateSceneJson(FIXTURE, SCENE_PATH, [])).toBe(FIXTURE);
    });
});
