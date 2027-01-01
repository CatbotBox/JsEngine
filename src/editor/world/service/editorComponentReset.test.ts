import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {Component} from "../../../engine/core";
import type {Entity} from "../../../engine/core";
import {NULL_ENTITY} from "../../../engine/core/entity";
import {Vec3} from "../../../engine/math/types/vec";
import {Color} from "../../../engine/rendering/color";
import {Sprite} from "../../../engine/rendering/2d/sprite";
import {SpriteImage} from "../../../engine/rendering/2d/spriteImage";
import {componentSchema, structFields} from "../../../engine/scene";
import type {ComponentSchemaRegistry, PrefabAsset, SceneJsonObject} from "../../../engine/scene";
import {LocalPosition} from "../../../engine/translation/localPosition";
import {componentTargetOf, PREFAB_LINK_RESET_REASON, REQUIRED_ENTITY_RESET_REASON} from "../../model/componentCommands";
import {isHiddenComponent} from "../../model/componentVisibility";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {projectTreeOf} from "../../model/memoryProjectTree";
import {ask, byName, disposeEditorWorlds, editorWorld, fieldsOf, LEVEL_PATH, savedSceneText, workspaceOver} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

const GEAR = "Gear";
const LAUNCHER = "Launcher";
const LOOSE = "Loose";
const SPRITE = "Sprite";
const RED_RGB = Color.rgb(255, 0, 0);
const SHOT_PATH = "prefabs/shot.prefab.json";
const WHEEL_PATH = "prefabs/wheel.prefab.json";
const SHOT_TEXT = savedSceneText({name: "shot"});
const GEAR_DEFAULTS = {speed: 8, on: true, label: "gear", axis: [0, 1, 0], teeth: [1, 2], spare: {count: 3}, drives: null};
const GEAR_TUNED = {speed: 5, on: false, label: "tuned", axis: [1, 0, 0], teeth: [9], spare: {count: 7}, drives: 1};

class Spare {
    public count = 3;
}

class Gear extends Component {
    public static readonly schema = componentSchema(Gear, GEAR)
        .number("speed").boolean("on").string("label").vec3("axis").list("teeth", {kind: "number"})
        .struct("spare", structFields<Spare>().number("count").build(), {create: () => new Spare()})
        .entity("drives")
        .build();

    public speed = 8;
    public on = true;
    public label = "gear";
    public readonly axis = Vec3.alloc(0, 1, 0);
    public teeth = [1, 2];
    public spare = new Spare();
    public drives: Entity = NULL_ENTITY;
}

class Launcher extends Component {
    public static readonly schema = componentSchema(Launcher, LAUNCHER).prefab("shot", {defaultPath: SHOT_PATH}).number("power").build();

    public shot: PrefabAsset | undefined = undefined;
    public power = 1;
}

class Loose extends Component {
    public weight = 2;
}

const LEVEL_TEXT = savedSceneText(
    {name: "tuned", components: {LocalPosition: {xyz: [0, 0, 0]}, Gear: GEAR_TUNED}},
    {name: "other", components: {Gear: {...GEAR_TUNED, drives: null}}},
    {name: "fresh", components: {Gear: GEAR_DEFAULTS}},
    {name: "armed", components: {Launcher: {shot: null, power: 4}}},
);

interface Page {
    readonly harnessed: Harnessed;
    readonly workspace: EditorWorkspace;
    readonly statuses: string[];
}

function register(registry: ComponentSchemaRegistry): void {
    registry.registerComponentClass(Gear);
    registry.registerComponentClass(Launcher);
}

async function pageOf(files: Readonly<Record<string, string>> = {[SHOT_PATH]: SHOT_TEXT}, sceneText = LEVEL_TEXT): Promise<Page> {
    const harnessed = editorWorld(() => undefined, {files, register});
    const workspace = workspaceOver(harnessed, {files: projectTreeOf({...files, [LEVEL_PATH]: sceneText}), startScene: LEVEL_PATH});
    await workspace.loadSchemas();
    await workspace.scenes.openStartScene();
    const statuses: string[] = [];
    workspace.on("status", () => statuses.push(`${workspace.status.level}: ${workspace.status.text}`));
    return {harnessed, workspace, statuses};
}

async function named(page: Page, name: string): Promise<Entity> {
    return byName((await ask(page.harnessed, {op: "listEntities"})).entities, name)!.entity;
}

async function valuesOf(page: Page, entity: Entity, typeName: string): Promise<unknown> {
    return fieldsOf(await ask(page.harnessed, {op: "getEntity", entity}), typeName);
}

async function editedScenes(page: Page): Promise<number> {
    return (await ask(page.harnessed, {op: "listEntities"})).editedSceneIds.length;
}

afterEach(disposeEditorWorlds);

describe("Reset on a component", () => {
    test("gives every field the value a newly added component has, as one undo step", async () => {
        const page = await pageOf(), {workspace} = page;
        const tuned = await named(page, "tuned"), armed = await named(page, "armed");
        const before = await valuesOf(page, tuned, GEAR);

        await workspace.resetComponent([tuned], GEAR);
        expect(await valuesOf(page, tuned, GEAR)).toEqual(GEAR_DEFAULTS);
        expect([workspace.undo.depth, workspace.undo.undoLabel, await editedScenes(page)]).toEqual([1, "Reset Gear", 1]);
        await workspace.addComponent([armed], GEAR);
        expect(await valuesOf(page, armed, GEAR)).toEqual(await valuesOf(page, tuned, GEAR));
        await workspace.undoLast();

        await workspace.undoLast();
        expect(await valuesOf(page, tuned, GEAR)).toEqual(before);
        await workspace.redoLast();
        expect(await valuesOf(page, tuned, GEAR)).toEqual(GEAR_DEFAULTS);
    });

    test("sets an asset field's default asset, and undo empties it again", async () => {
        const page = await pageOf(), {workspace} = page, armed = await named(page, "armed");
        await workspace.resetComponent([armed], LAUNCHER);
        expect(await valuesOf(page, armed, LAUNCHER)).toEqual({shot: {path: SHOT_PATH}, power: 1});
        await workspace.undoLast();
        expect(await valuesOf(page, armed, LAUNCHER)).toEqual({shot: null, power: 4});
    });

    test("of a sprite with an image made in code can be undone", async () => {
        const page = await pageOf(), {workspace} = page;
        const entity = page.harnessed.world.entityManager.createEntity("dot", [new LocalPosition(), new Sprite(SpriteImage.solid(2, 1, RED_RGB))]);
        const image = async () => (await ask(page.harnessed, {op: "getField", entity, typeName: SPRITE, key: "image"})).value;
        const before = await image();
        await workspace.resetComponent([entity], SPRITE);
        expect(await image()).toBe(null);
        await workspace.undoLast();
        expect(await image()).toEqual(before);
    });

    test("of a component at its defaults adds no undo step and leaves the scene unedited", async () => {
        const page = await pageOf(), {workspace} = page;
        await workspace.resetComponent([await named(page, "fresh")], GEAR);
        expect([workspace.undo.depth, await editedScenes(page), page.statuses]).toEqual([0, 0, []]);
    });

    test("resets all selected entities in one undo step", async () => {
        const page = await pageOf(), {workspace} = page;
        const entities = [await named(page, "tuned"), await named(page, "fresh"), await named(page, "other")];
        const values = () => Promise.all(entities.map(entity => valuesOf(page, entity, GEAR)));
        const before = await values();

        await workspace.resetComponent(entities, GEAR);
        expect(await values()).toEqual([GEAR_DEFAULTS, GEAR_DEFAULTS, GEAR_DEFAULTS]);
        expect(workspace.undo.depth).toBe(1);
        await workspace.undoLast();
        expect(await values()).toEqual(before);
    });

    test("that fails on a missing default asset leaves the component as it was and says why", async () => {
        const page = await pageOf({}), {workspace} = page, armed = await named(page, "armed");
        await workspace.resetComponent([armed], LAUNCHER);
        expect(await valuesOf(page, armed, LAUNCHER)).toEqual({shot: null, power: 4});
        expect([workspace.undo.depth, await editedScenes(page), page.statuses.length]).toEqual([0, 0, 1]);
        expect(page.statuses[0].startsWith("error: Could not reset Launcher: ") && page.statuses[0].includes(SHOT_PATH)).toBe(true);
    });

    test("works on the only component of a class without a schema", async () => {
        const page = await pageOf(), {workspace} = page, {entityManager} = page.harnessed.world;
        const loose = new Loose();
        loose.weight = 6;
        const entity = entityManager.createEntity("loose", [new LocalPosition(), loose]);
        await workspace.loadSchemas();

        await workspace.resetComponent([entity], LOOSE);
        expect(await valuesOf(page, entity, LOOSE)).toEqual({weight: 2});
        await workspace.undoLast();
        expect(await valuesOf(page, entity, LOOSE)).toEqual({weight: 6});
    });

    test("of an edited prefab instance gives the script's defaults, which are overrides where the prefab differs, and Revert goes back to the prefab", async () => {
        const wheel = {name: "wheel", components: {Gear: {...GEAR_DEFAULTS, speed: 6}}};
        const wheelText = savedSceneText(wheel);
        const page = await pageOf({[WHEEL_PATH]: wheelText}), {workspace} = page;
        const {roots: [root]} = await ask(page.harnessed, {op: "instantiateEntities", documentText: wheelText, prefabSourcePath: WHEEL_PATH});
        await ask(page.harnessed, {op: "setField", entity: root, typeName: GEAR, key: "label", value: "mine"});
        const overrides = async () => (await ask(page.harnessed, {op: "getPrefabOverrides", entity: root})).overrides;
        expect(await overrides()).toEqual(["/Gear.label"]);

        await workspace.resetComponent([root], GEAR);
        expect([await valuesOf(page, root, GEAR), await overrides()]).toEqual([GEAR_DEFAULTS, ["/Gear.speed"]]);
        await workspace.undoLast();
        expect(await overrides()).toEqual(["/Gear.label"]);
        await workspace.redoLast();
        await ask(page.harnessed, {op: "revertPrefabInstance", entity: root});
        expect([await valuesOf(page, root, GEAR), await overrides()]).toEqual([{...GEAR_DEFAULTS, speed: 6}, []]);
    });

    test("while the game plays changes the running game without an undo step, and Stop puts the scene's values back", async () => {
        const page = await pageOf(), {workspace} = page, tuned = await named(page, "tuned");
        const before = await valuesOf(page, tuned, GEAR);
        workspace.applyServiceState(await ask(page.harnessed, {op: "setMode", mode: "play"}));
        await workspace.resetComponent([tuned], GEAR);
        expect(await valuesOf(page, tuned, GEAR)).toEqual(GEAR_DEFAULTS);
        workspace.applyServiceState(await ask(page.harnessed, {op: "setMode", mode: "edit"}));
        expect([await valuesOf(page, tuned, GEAR), workspace.undo.depth, await editedScenes(page)]).toEqual([before, 0, 0]);
    });

    test("puts a transform at zero position, no rotation and scale 1, and keeps its name, parent, children and other components", async () => {
        const text = savedSceneText(
            {name: "base", components: {LocalPosition: {xyz: [1, 1, 1]}}},
            {name: "arm", components: {LocalPosition: {xyz: [3, 2, 1]}, LocalRotation: {xyzw: [0, 0, 1, 0]}, LocalScale: {xyz: [2, 2, 2]}, Parent: {entity: 1}, LocalToWorld: {}}},
            {name: "hand", components: {LocalPosition: {xyz: [0, 4, 0]}, Parent: {entity: 2}}},
        );
        const page = await pageOf({}, text), {workspace} = page, arm = await named(page, "arm");
        const identity = async () => (await ask(page.harnessed, {op: "listEntities"})).entities;
        const before = await identity();
        for (const typeName of ["LocalPosition", "LocalRotation", "LocalScale"]) await workspace.resetComponent([arm], typeName);
        const details = await ask(page.harnessed, {op: "getEntity", entity: arm});
        expect([fieldsOf(details, "LocalPosition"), fieldsOf(details, "LocalRotation"), fieldsOf(details, "LocalScale")])
            .toEqual([{xyz: [0, 0, 0]}, {xyzw: [0, 0, 0, 1]}, {xyz: [1, 1, 1]}]);
        expect(await identity()).toEqual(before);
    });

    test("is not offered for the links to a parent and to a prefab, and the link to a scene is not shown", async () => {
        const {workspace} = await pageOf();
        const problemOf = (typeName: string) => componentTargetOf([], typeName, workspace.schemas.get(typeName), undefined).resetProblem;
        expect(["Parent", "PrefabInstance", GEAR].map(problemOf)).toEqual([REQUIRED_ENTITY_RESET_REASON, PREFAB_LINK_RESET_REASON, undefined]);
        expect(isHiddenComponent(workspace.schemas.get("SceneInstance"))).toBe(true);
    });

    test("leaves each newly added engine component as it is", async () => {
        const page = await pageOf(), {workspace} = page;
        const offered = [...workspace.schemas.values()].filter(schema =>
            schema.persistence === "fields" && !isHiddenComponent(schema) && componentTargetOf([], schema.typeName, schema, undefined).resetProblem === undefined);
        const changed: string[] = [];
        for (const {typeName} of offered) {
            const {entity} = await ask(page.harnessed, {op: "createEntity", name: typeName, components: {[typeName]: {} satisfies SceneJsonObject}});
            await workspace.resetComponent([entity], typeName);
            if (workspace.undo.depth > 0) changed.push(typeName);
        }
        expect([changed, page.statuses, offered.length > 0]).toEqual([[], [], true]);
    });
});
