import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {sceneText} from "../../../engine/testing/sceneDocuments";
import {Component, Resource} from "../../../engine/core";
import type {Entity} from "../../../engine/core";
import {LocalPosition} from "../../../engine/translation/localPosition";
import {componentSchema, resourceSchema, structFields} from "../../../engine/scene";
import type {PrefabAsset} from "../../../engine/scene";
import {ask, disposeEditorWorlds, editorWorld, fieldsOf, savedSceneText} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

const SHOT_PATH = "prefabs/shot.prefab.json";
const SHOT_REFERENCE = {path: SHOT_PATH};
const RANGE_PATH = "scenes/range.scene.json";

class Launcher extends Component {
    public static readonly schema = componentSchema(Launcher, "Launcher").prefab("shot", {defaultPath: SHOT_PATH}).build();

    public shot: PrefabAsset | undefined = undefined;
}

class Holder extends Component {
    public static readonly schema = componentSchema(Holder, "Holder").prefab("shot").build();

    public shot: PrefabAsset | undefined = undefined;
}

class Spare {
    public shot: PrefabAsset | undefined = undefined;
}

const SPARE_FIELDS = structFields<Spare>().prefab("shot", {defaultPath: SHOT_PATH}).build();
const SPARE_OPTIONS = {typeName: "Spare", create: () => new Spare()};

class Rack extends Component {
    public static readonly schema = componentSchema(Rack, "Rack")
        .struct("spare", SPARE_FIELDS, SPARE_OPTIONS)
        .list("spares", {kind: "struct", fields: SPARE_FIELDS, ...SPARE_OPTIONS})
        .build();

    public spare = new Spare();
    public spares: Spare[] = [];
}

class Depot extends Resource {
    public static readonly schema = resourceSchema(Depot, "Depot").struct("spare", SPARE_FIELDS, SPARE_OPTIONS).build();

    public spare = new Spare();
}

class Arsenal extends Resource {
    public static readonly schema = resourceSchema(Arsenal, "Arsenal").prefab("shot", {defaultPath: SHOT_PATH}).build();

    public shot: PrefabAsset | undefined = undefined;
}

afterEach(disposeEditorWorlds);

const SHOT_TEXT = sceneText({name: "shot"});
const RANGE_TEXT = savedSceneText(
    {name: "defaulted", components: {Launcher: {}}},
    {name: "emptied", components: {Launcher: {shot: null}}},
    {name: "held", components: {Holder: {shot: SHOT_REFERENCE}}},
    {name: "unheld", components: {Holder: {shot: null}}},
);

function launcherWorld(): {readonly harnessed: Harnessed, readonly target: Entity} {
    let target = 0 as Entity;
    const harnessed = editorWorld(world => {
        target = world.entityManager.createEntity("target", [new LocalPosition()]);
    }, {files: {[SHOT_PATH]: SHOT_TEXT}, register: registry => {
        registry.registerComponentClass(Launcher);
        registry.registerComponentClass(Holder);
        registry.registerComponentClass(Rack);
        registry.registerResourceClass(Arsenal);
        registry.registerResourceClass(Depot);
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

    test("schema descriptions name an asset field's default path, and only when it has one", async () => {
        const {harnessed} = launcherWorld();
        const {components} = await ask(harnessed, {op: "describeSchemas"});
        const shotOf = (typeName: string) => components.find(component => component.typeName === typeName)?.fields.find(field => field.key === "shot");
        expect(shotOf("Launcher")).toEqual({key: "shot", kind: "asset", assetType: "prefab", defaultPath: SHOT_PATH});
        expect(shotOf("Holder")).toEqual({key: "shot", kind: "asset", assetType: "prefab"});
    });

    test("a new component, list element and resource give struct members their default asset, preloaded, while null stays empty", async () => {
        const {harnessed, target} = launcherWorld();
        const added = await ask(harnessed, {op: "addComponent", entity: target, typeName: "Rack"});
        expect(fieldsOf(added, "Rack")).toEqual({spare: {shot: SHOT_REFERENCE}, spares: []});
        expect(harnessed.preloaded).toEqual([[SHOT_PATH]]);

        const created = (await ask(harnessed, {op: "createEntity", name: "bare", components: {Rack: {spare: {shot: null}}}})).entity;
        expect(fieldsOf(await ask(harnessed, {op: "getEntity", entity: created}), "Rack")).toEqual({spare: {shot: null}, spares: []});

        const rack = (await ask(harnessed, {op: "describeSchemas"})).components.find(component => component.typeName === "Rack");
        const spares = rack?.fields.find(field => field.key === "spares");
        expect(spares?.kind === "list" ? spares.elementDefault : undefined).toEqual({shot: SHOT_REFERENCE});

        expect(await ask(harnessed, {op: "defaultResourceFields", typeName: "Depot"})).toEqual({fields: {spare: {shot: SHOT_REFERENCE}}});
        expect((await ask(harnessed, {op: "addResource", typeName: "Depot"})).fields).toEqual({spare: {shot: SHOT_REFERENCE}});
    });

    test("a scene saves back to the same text: a defaulted field stays absent, and null or a path stays as written with or without a default", async () => {
        const {harnessed} = launcherWorld();
        await ask(harnessed, {op: "loadScene", sceneText: RANGE_TEXT, path: RANGE_PATH});
        expect((await ask(harnessed, {op: "saveScene"})).sceneText).toBe(RANGE_TEXT);
    });

    test("defaultResourceFields and addResource start from the default asset", async () => {
        const {harnessed} = launcherWorld();
        expect(await ask(harnessed, {op: "defaultResourceFields", typeName: "Arsenal"})).toEqual({fields: {shot: SHOT_REFERENCE}});
        const added = await ask(harnessed, {op: "addResource", typeName: "Arsenal"});
        expect(added.fields).toEqual({shot: SHOT_REFERENCE});
    });
});
