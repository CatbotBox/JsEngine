import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {Component, Resource} from "../../../engine/core";
import type {Entity} from "../../../engine/core";
import {LocalPosition} from "../../../engine/translation/localPosition";
import {componentSchema, FIRST_SCENE_ENTITY_ID, resourceSchema, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../../engine/scene";
import type {PrefabAsset} from "../../../engine/scene";
import {ask, disposeEditorWorlds, editorWorld, fieldsOf} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

const SHOT_PATH = "prefabs/shot.prefab.json";
const SHOT_REFERENCE = {path: SHOT_PATH};

class Launcher extends Component {
    public static readonly schema = componentSchema(Launcher, "Launcher").prefab("shot", {defaultPath: SHOT_PATH}).build();

    public shot: PrefabAsset | undefined = undefined;
}

class Arsenal extends Resource {
    public static readonly schema = resourceSchema(Arsenal, "Arsenal").prefab("shot", {defaultPath: SHOT_PATH}).build();

    public shot: PrefabAsset | undefined = undefined;
}

afterEach(disposeEditorWorlds);

function shotText(): string {
    return JSON.stringify({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [{id: FIRST_SCENE_ENTITY_ID, name: "shot", enabled: true, components: {}}]});
}

function launcherWorld(): {readonly harnessed: Harnessed, readonly target: Entity} {
    let target = 0 as Entity;
    const harnessed = editorWorld(world => {
        target = world.entityManager.createEntity("target", [new LocalPosition()]);
    }, {files: {[SHOT_PATH]: shotText()}, register: registry => {
        registry.registerComponentClass(Launcher);
        registry.registerResourceClass(Arsenal);
    }});
    return {harnessed, target};
}

describe("default asset paths in the editor", () => {
    test("adding a component without values preloads and sets the default asset; null leaves it empty", async () => {
        const {harnessed, target} = launcherWorld();
        const added = await ask(harnessed, {op: "addComponent", entity: target, typeName: "Launcher"});
        expect(fieldsOf(added, "Launcher")).toEqual({shot: SHOT_REFERENCE});
        expect(harnessed.preloaded).toEqual([[SHOT_PATH]]);

        const created = (await ask(harnessed, {op: "createEntity", name: "empty", components: {Launcher: {shot: null}}})).entity;
        expect(fieldsOf(await ask(harnessed, {op: "getEntity", entity: created}), "Launcher")).toEqual({shot: null});
    });

    test("defaultResourceFields and addResource start from the default asset", async () => {
        const {harnessed} = launcherWorld();
        expect(await ask(harnessed, {op: "defaultResourceFields", typeName: "Arsenal"})).toEqual({fields: {shot: SHOT_REFERENCE}});
        const added = await ask(harnessed, {op: "addResource", typeName: "Arsenal"});
        expect(added.fields).toEqual({shot: SHOT_REFERENCE});
    });
});
