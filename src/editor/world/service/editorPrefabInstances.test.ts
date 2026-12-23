import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import type {Entity} from "../../../engine/core";
import {parseSceneDocument, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../../engine/scene";
import type {SceneDocument, SceneEntityRecord, SceneFieldValues} from "../../../engine/scene";
import {ask, childrenOf, fieldsOf} from "./editorServiceTestHarness";
import {componentOf, disposePages, entityNamed, moveTo, openedPage, OTHER_PATH, savedContent, savedText} from "./linkedSceneTestHarness";
import type {Page} from "./linkedSceneTestHarness";

const CABINET = "prefabs/cabinet.prefab.json";
const ROOM = "prefabs/room.prefab.json";
const HOUSE = "scenes/house.scene.json";
const SHED = "scenes/shed.scene.json";
const CABINET_ID = 1, DOOR_ID = 2, HINGE_ID = 3, SHELF_ID = 4, LAMP_ID = 5, VASE_ID = 6;
const IN_SCENE = 10;
const SWITCH_ID = 90;
const ROOM_ID = 1, NESTED = 20;
const HINGE_START: readonly number[] = [0, 1, 0];
const HINGE_MOVED: readonly number[] = [0, 7, 0];
const SHELF_START: readonly number[] = [0, 2, 0];
const SHELF_LOWERED: readonly number[] = [0, 1.5, 0];

afterEach(disposePages);

function record(id: number, name: string, parentOrNone: number | undefined, xyz: readonly number[], more: Readonly<Record<string, SceneFieldValues>> = {}): SceneEntityRecord {
    return {id, name, enabled: true, components: {LocalPosition: {xyz: [...xyz]}, ...(parentOrNone === undefined ? {} : {Parent: {entity: parentOrNone}}), ...more}};
}

function documentOf(entities: readonly SceneEntityRecord[]): SceneDocument {
    return {format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [...entities]};
}

function cabinet(): SceneDocument {
    return documentOf([
        record(CABINET_ID, "Cabinet", undefined, [0, 0, 0]),
        record(DOOR_ID, "Door", CABINET_ID, [1, 0, 0]),
        record(HINGE_ID, "Hinge", DOOR_ID, HINGE_START),
        record(SHELF_ID, "Shelf", CABINET_ID, SHELF_START),
    ]);
}

function instanceOf(prefab: SceneDocument, sourcePath: string, firstId: number, parentOrNone?: number): SceneEntityRecord[] {
    const listed = prefab.entities.map(({id}) => ({entity: firstId + id, id}));
    return prefab.entities.map(({id, name, components}, index) => {
        const parentId = index === 0 ? parentOrNone : firstId + Number(components.Parent.entity);
        const {Parent: _, ...own} = components;
        return {
            id: firstId + id,
            name,
            enabled: true,
            components: {
                ...own,
                ...(parentId === undefined ? {} : {Parent: {entity: parentId}}),
                ...(index === 0 ? {PrefabInstance: {sourcePath, overrides: [], entities: listed}} : {}),
            },
        };
    });
}

function room(): SceneDocument {
    return documentOf([record(ROOM_ID, "Room", undefined, [0, 0, 0]), ...instanceOf(cabinet(), CABINET, NESTED, ROOM_ID)]);
}

function textOf(document: SceneDocument): string {
    return JSON.stringify(document);
}

function sceneWith(instance: readonly SceneEntityRecord[], hingeId: number): string {
    return textOf(documentOf([...instance, record(SWITCH_ID, "Switch", undefined, [0, 0, 0], {Lever: {opens: hingeId, force: 1}})]));
}

interface NotedPage extends Page {
    readonly notices: string[];
}

async function settled(page: Page): Promise<void> {
    await page.workspace.run(async () => undefined);
}

async function pageWith(files: Readonly<Record<string, string>>): Promise<NotedPage> {
    const page = await openedPage(null);
    const notices: string[] = [];
    for (const [path, text] of Object.entries(files)) await page.files.write(path, text);
    page.workspace.on("status", () => notices.push(`${page.workspace.status.level}: ${page.workspace.status.text}`));
    return {...page, notices};
}

async function housePage(): Promise<NotedPage> {
    const page = await pageWith({
        [CABINET]: textOf(cabinet()),
        [HOUSE]: sceneWith(instanceOf(cabinet(), CABINET, IN_SCENE), IN_SCENE + HINGE_ID),
    });
    await page.workspace.scenes.openScene(HOUSE);
    await settled(page);
    return page;
}

async function changePrefab(page: Page, path: string, edit: (document: SceneDocument) => SceneDocument): Promise<void> {
    await page.files.write(path, textOf(edit(parseSceneDocument(await page.files.readText(path)))));
    await page.workspace.updateInstancesOf([path]);
}

function nameOf(page: Page, entity: Entity): string | undefined {
    return page.harnessed.world.entityManager.nameOf(entity);
}

async function childNames(page: Page, name: string): Promise<(string | undefined)[]> {
    return childrenOf(page.harnessed.world, await entityNamed(page, name)).map(child => nameOf(page, child));
}

async function positionOf(page: Page, name: string): Promise<unknown> {
    return (await componentOf(page, name, "LocalPosition"))?.xyz;
}

async function overridesOf(page: Page, name = "Cabinet"): Promise<readonly string[]> {
    return (await ask(page.harnessed, {op: "getPrefabOverrides", entity: await entityNamed(page, name)})).overrides;
}

async function switchTarget(page: Page): Promise<string | undefined> {
    const target = (await componentOf(page, "Switch", "Lever"))?.opens;
    return typeof target === "number" ? nameOf(page, target as Entity) : undefined;
}

async function expectHingeKept(page: Page): Promise<void> {
    expect([await positionOf(page, "Hinge"), await switchTarget(page)]).toEqual([HINGE_MOVED, "Hinge"]);
}

async function namesInWorld(page: Page): Promise<(string | null)[]> {
    return (await ask(page.harnessed, {op: "listEntities"})).entities.map(summary => summary.name);
}

const reordered = ({entities: [root, door, hinge, shelf]}: SceneDocument) =>
    documentOf([shelf, hinge, root, door].map(entity => entity === shelf ? {...shelf, siblingIndex: 0} : entity === door ? {...door, siblingIndex: 1} : entity));

const withLampFirst = (document: SceneDocument) => documentOf([
    ...document.entities.map(entity => entity.id === DOOR_ID ? {...entity, siblingIndex: 1} : entity.id === SHELF_ID ? {...entity, siblingIndex: 2} : entity),
    {...record(LAMP_ID, "Lamp", CABINET_ID, [0, 3, 0]), siblingIndex: 0},
]);

const withoutDoor = (document: SceneDocument) => documentOf(document.entities.filter(({id}) => id !== DOOR_ID && id !== HINGE_ID));

const withLoweredShelf = (document: SceneDocument) =>
    documentOf(document.entities.map(entity => entity.id === SHELF_ID ? record(SHELF_ID, "Shelf", CABINET_ID, SHELF_LOWERED) : entity));

describe("a prefab's children in an instance", () => {
    test("reordering the prefab's children keeps each one's override and the links to it, and the instance follows the order", async () => {
        const page = await housePage();
        const hinge = await entityNamed(page, "Hinge");
        await moveTo(page, "Hinge", HINGE_START, HINGE_MOVED);
        await changePrefab(page, CABINET, reordered);
        expect(await childNames(page, "Cabinet")).toEqual(["Shelf", "Door"]);
        expect([await entityNamed(page, "Hinge"), await overridesOf(page)]).toEqual([hinge, ["3/LocalPosition.xyz"]]);
        await expectHingeKept(page);
        expect(page.notices).toEqual([`info: Loaded 5 entities from ${HOUSE}`, `info: Updated 1 instance of ${CABINET}`]);
    });

    test("a child inserted before the others arrives in its place and leaves their overrides and links alone", async () => {
        const page = await housePage();
        await moveTo(page, "Hinge", HINGE_START, HINGE_MOVED);
        await changePrefab(page, CABINET, withLampFirst);
        expect(await childNames(page, "Cabinet")).toEqual(["Lamp", "Door", "Shelf"]);
        expect(await overridesOf(page)).toEqual(["3/LocalPosition.xyz"]);
        await expectHingeKept(page);
        expect(parseSceneDocument(await savedText(page)).entities.find(({name}) => name === "Lamp")?.id).toBe(SWITCH_ID + 1);
    });

    test("removing one child keeps the overrides and links of the others", async () => {
        const page = await housePage();
        await moveTo(page, "Hinge", HINGE_START, HINGE_MOVED);
        await changePrefab(page, CABINET, document => documentOf(document.entities.filter(({id}) => id !== SHELF_ID)));
        expect(await childNames(page, "Cabinet")).toEqual(["Door"]);
        expect(await overridesOf(page)).toEqual(["3/LocalPosition.xyz"]);
        await expectHingeKept(page);
    });

    test("a removed child that was changed here is named with what is lost, and undo brings back its override, its added child and the link", async () => {
        const page = await housePage(), {workspace} = page;
        await moveTo(page, "Hinge", HINGE_START, HINGE_MOVED);
        await workspace.createEmpty(await entityNamed(page, "Door"));
        const before = await savedContent(page);
        await changePrefab(page, CABINET, withoutDoor);
        expect([await childNames(page, "Cabinet"), await switchTarget(page), await overridesOf(page)]).toEqual([["Shelf"], undefined, []]);
        expect(page.notices.filter(notice => notice.startsWith("warn"))).toEqual([
            `warn: "Door" was removed from "Cabinet", as ${CABINET} no longer has it, along with its added children ("Entity")`,
            `warn: "Hinge" was removed from "Cabinet", as ${CABINET} no longer has it, along with its overrides (LocalPosition.xyz)`,
        ]);

        const updated = await savedContent(page);
        await workspace.undoLast();
        expect(await savedContent(page)).toBe(before);
        expect(await childNames(page, "Door")).toEqual(["Hinge", "Entity"]);
        await expectHingeKept(page);
        await workspace.redoLast();
        expect(await savedContent(page)).toBe(updated);
    });

    test("a child removed in the instance stays away until its override is reverted", async () => {
        const page = await housePage(), {workspace} = page;
        await workspace.destroy([await entityNamed(page, "Door")]);
        expect(await overridesOf(page)).toEqual(["2/@removed", "3/@removed"]);
        await changePrefab(page, CABINET, withLoweredShelf);
        expect([await childNames(page, "Cabinet"), await positionOf(page, "Shelf")]).toEqual([["Shelf"], SHELF_LOWERED]);
        await workspace.revertPrefab(await entityNamed(page, "Cabinet"));
        expect([await childNames(page, "Cabinet"), await childNames(page, "Door"), await overridesOf(page)]).toEqual([["Door", "Shelf"], ["Hinge"], []]);
    });

    test("a link the prefab gets to a child removed in the instance is empty there, no override, and is made when the child comes back", async () => {
        const page = await housePage(), {workspace} = page;
        await workspace.destroy([await entityNamed(page, "Shelf")]);
        await changePrefab(page, CABINET, ({entities: [root, ...children]}) =>
            documentOf([{...root, components: {...root.components, Lever: {opens: SHELF_ID, force: 1}}}, ...children]));
        const cabinetRoot = await entityNamed(page, "Cabinet");
        expect(await overridesOf(page)).toEqual(["4/@removed"]);
        await ask(page.harnessed, {op: "revertPrefabInstance", entity: cabinetRoot, paths: ["4/@removed"]});
        expect((await componentOf(page, "Cabinet", "Lever"))?.opens).toBe(await entityNamed(page, "Shelf"));
        expect(await overridesOf(page)).toEqual([]);
    });

    test("a child moved to another parent stays there through an update, with its other fields following the prefab", async () => {
        const page = await housePage(), {workspace} = page;
        await workspace.reparent([await entityNamed(page, "Shelf")], {parent: await entityNamed(page, "Door"), before: null});
        const overrides = await overridesOf(page);
        expect(overrides.includes("4/Parent.entity")).toBe(true);
        await ask(page.harnessed, {op: "revertPrefabInstance", entity: await entityNamed(page, "Cabinet"), paths: overrides.filter(path => path !== "4/Parent.entity")});
        await changePrefab(page, CABINET, withLoweredShelf);
        expect([await childNames(page, "Door"), await positionOf(page, "Shelf"), await overridesOf(page)]).toEqual([["Hinge", "Shelf"], SHELF_LOWERED, ["4/Parent.entity"]]);
        await workspace.revertPrefab(await entityNamed(page, "Cabinet"));
        expect([await childNames(page, "Cabinet"), await childNames(page, "Door")]).toEqual([["Door", "Shelf"], ["Hinge"]]);
    });

    test("a child moved under one the prefab drops goes back to its parent, and a notice names it", async () => {
        const page = await housePage(), {workspace} = page;
        await workspace.reparent([await entityNamed(page, "Shelf")], {parent: await entityNamed(page, "Door"), before: null});
        await changePrefab(page, CABINET, withoutDoor);
        expect(await childNames(page, "Cabinet")).toEqual(["Shelf"]);
        expect(page.notices.includes(`warn: "Shelf" in "Cabinet" is back under its parent in ${CABINET}, as it can no longer be where it was moved to`)).toBe(true);
    });

    test("the prefab turning a parent and its child around is followed, whatever was moved in the instance", async () => {
        const page = await housePage(), {workspace} = page;
        await workspace.reparent([await entityNamed(page, "Shelf")], {parent: await entityNamed(page, "Hinge"), before: null});
        await changePrefab(page, CABINET, ({entities: [root, door, hinge, shelf]}) => documentOf([
            root,
            record(HINGE_ID, "Hinge", SHELF_ID, HINGE_START),
            {...door, components: {...door.components, Parent: {entity: HINGE_ID}}},
            shelf,
        ].map(entity => entity.id === hinge.id ? {...entity, enabled: hinge.enabled} : entity)));
        expect([await childNames(page, "Cabinet"), await childNames(page, "Shelf"), await childNames(page, "Hinge")]).toEqual([["Shelf"], ["Hinge"], ["Door"]]);
    });

    test("an own order of the children goes back to the prefab's at an update, with a notice, and an added child keeps its place", async () => {
        const page = await housePage(), {workspace} = page;
        const cabinetRoot = await entityNamed(page, "Cabinet");
        await workspace.createEmpty(cabinetRoot);
        await workspace.reparent([await entityNamed(page, "Entity")], {parent: cabinetRoot, before: await entityNamed(page, "Shelf")});
        await workspace.reparent([await entityNamed(page, "Shelf")], {parent: cabinetRoot, before: await entityNamed(page, "Door")});
        expect([await childNames(page, "Cabinet"), await overridesOf(page)]).toEqual([["Shelf", "Door", "Entity"], ["/@added"]]);
        await changePrefab(page, CABINET, withLoweredShelf);
        expect(await childNames(page, "Cabinet")).toEqual(["Door", "Shelf", "Entity"]);
        expect(page.notices.filter(notice => notice.includes("order"))).toEqual([`info: The children of "Cabinet" are back in the order of ${CABINET}`]);
    });
});

describe("the changed mark of a scene whose instances follow their prefab", () => {
    test("an update that changes the scene marks it until it is undone or saved, and one that changes nothing doesn't", async () => {
        const page = await housePage(), {scenes} = page.workspace;
        await changePrefab(page, CABINET, document => document);
        expect(scenes.dirty).toBe(false);
        await changePrefab(page, CABINET, withLoweredShelf);
        expect(scenes.dirty).toBe(true);
        await page.workspace.undoLast();
        expect([await positionOf(page, "Shelf"), await overridesOf(page), scenes.dirty]).toEqual([SHELF_START, [], false]);
        await page.workspace.redoLast();
        expect([await positionOf(page, "Shelf"), scenes.dirty]).toEqual([SHELF_LOWERED, true]);
        expect([await scenes.save(), scenes.dirty]).toEqual([true, false]);
        await changePrefab(page, CABINET, document => document);
        expect(scenes.dirty).toBe(false);
    });

    test("a scene opened behind its prefab is marked until the update is undone, and an edit after that joins the overrides in its file", async () => {
        const saved = instanceOf(cabinet(), CABINET, IN_SCENE);
        const [root, door] = saved;
        saved[0] = {...root, components: {...root.components, PrefabInstance: {...root.components.PrefabInstance, overrides: ["2/LocalPosition.xyz"]}}};
        saved[1] = {...door, components: {...door.components, LocalPosition: {xyz: [4, 0, 0]}}};
        const page = await pageWith({[CABINET]: textOf(withLoweredShelf(cabinet())), [HOUSE]: sceneWith(saved, IN_SCENE + HINGE_ID)}), {scenes} = page.workspace;
        await scenes.openScene(HOUSE);
        await settled(page);
        expect([await positionOf(page, "Shelf"), await overridesOf(page), scenes.dirty]).toEqual([SHELF_LOWERED, ["2/LocalPosition.xyz"], true]);
        await page.workspace.undoLast();
        expect([await positionOf(page, "Shelf"), await overridesOf(page), scenes.dirty]).toEqual([SHELF_START, ["2/LocalPosition.xyz"], false]);
        await moveTo(page, "Hinge", HINGE_START, HINGE_MOVED);
        expect([await overridesOf(page), scenes.dirty]).toEqual([["2/LocalPosition.xyz", "3/LocalPosition.xyz"], true]);
        await changePrefab(page, CABINET, document => document);
        expect([await positionOf(page, "Shelf"), await positionOf(page, "Door"), await positionOf(page, "Hinge")]).toEqual([SHELF_LOWERED, [4, 0, 0], HINGE_MOVED]);
    });

    test("an edit after an undone update is the instance's only override, and the next update keeps it", async () => {
        const page = await housePage();
        await changePrefab(page, CABINET, withLoweredShelf);
        await page.workspace.undoLast();
        await moveTo(page, "Hinge", HINGE_START, HINGE_MOVED);
        expect(await overridesOf(page)).toEqual(["3/LocalPosition.xyz"]);
        await changePrefab(page, CABINET, document => document);
        expect([await positionOf(page, "Shelf"), await positionOf(page, "Hinge"), await overridesOf(page)]).toEqual([SHELF_LOWERED, HINGE_MOVED, ["3/LocalPosition.xyz"]]);
    });

    test("overrides applied from a saved scene mark it, and undo removes the mark", async () => {
        const page = await housePage(), {workspace} = page;
        await moveTo(page, "Hinge", HINGE_START, HINGE_MOVED);
        expect([await workspace.scenes.save(), workspace.scenes.dirty]).toEqual([true, false]);
        await workspace.applyPrefab(await entityNamed(page, "Cabinet"));
        expect([await overridesOf(page), workspace.scenes.dirty]).toEqual([[], true]);
        await workspace.undoLast();
        expect([await overridesOf(page), workspace.scenes.dirty]).toEqual([["3/LocalPosition.xyz"], false]);
    });
});

describe("applying an instance", () => {
    test("its added child gets an id of its own, the other instances follow, and undo and redo bring back the file and all instances", async () => {
        const page = await housePage(), {workspace} = page;
        const [first] = [await entityNamed(page, "Cabinet")];
        await workspace.duplicate([first]);
        const second = workspace.selection[0];
        await moveTo(page, "Hinge", HINGE_START, HINGE_MOVED);
        await workspace.createEmpty(first);
        const before = {file: await page.files.readText(CABINET), scene: await savedContent(page)};
        await workspace.applyPrefab(first);
        const applied = parseSceneDocument(await page.files.readText(CABINET));
        expect(applied.entities.map(({id, name}) => [id, name])).toEqual([[1, "Cabinet"], [2, "Door"], [3, "Hinge"], [4, "Shelf"], [5, "Entity"]]);
        expect(applied.entities[2].components.LocalPosition).toEqual({xyz: HINGE_MOVED});
        for (const root of [first, second]) {
            expect(childrenOf(page.harnessed.world, root).map(child => nameOf(page, child))).toEqual(["Door", "Shelf", "Entity"]);
            expect((await ask(page.harnessed, {op: "getPrefabOverrides", entity: root})).overrides).toEqual([]);
        }
        const after = {file: await page.files.readText(CABINET), scene: await savedContent(page)};

        await workspace.undoLast();
        expect({file: await page.files.readText(CABINET), scene: await savedContent(page)}).toEqual(before);
        await workspace.updateInstancesOf([CABINET]);
        expect(await savedContent(page)).toBe(before.scene);
        await workspace.redoLast();
        expect({file: await page.files.readText(CABINET), scene: await savedContent(page)}).toEqual(after);
    });
});

describe("opening a scene with instances", () => {
    test("an edit to a child right after opening is an override, and the next update keeps it", async () => {
        const page = await housePage();
        await moveTo(page, "Hinge", HINGE_START, HINGE_MOVED);
        expect(await overridesOf(page)).toEqual(["3/LocalPosition.xyz"]);
        await changePrefab(page, CABINET, document => documentOf(document.entities.map(entity => entity.id === HINGE_ID ? record(HINGE_ID, "Hinge", DOOR_ID, [0, 3, 0]) : entity)));
        await expectHingeKept(page);
    });

    test("a prefab changed while its scene was closed is followed when the scene opens, and undo gives the old state back", async () => {
        const saved = instanceOf(cabinet(), CABINET, IN_SCENE);
        saved[2].components.LocalPosition = {xyz: [...HINGE_MOVED]};
        const [root] = saved;
        saved[0] = {...root, components: {...root.components, PrefabInstance: {...root.components.PrefabInstance, overrides: ["3/LocalPosition.xyz"]}}};
        const page = await pageWith({[CABINET]: textOf(withLampFirst(cabinet())), [HOUSE]: sceneWith(saved, IN_SCENE + HINGE_ID)});
        await page.workspace.scenes.openScene(HOUSE);
        await settled(page);
        expect([await childNames(page, "Cabinet"), await overridesOf(page), page.workspace.scenes.dirty]).toEqual([["Lamp", "Door", "Shelf"], ["3/LocalPosition.xyz"], true]);
        await expectHingeKept(page);
        await page.workspace.undoLast();
        expect([await childNames(page, "Cabinet"), page.workspace.scenes.dirty]).toEqual([["Door", "Shelf"], false]);
        await expectHingeKept(page);
    });

    test("scenes in two tabs both follow a prefab that changed while neither was shown", async () => {
        const page = await housePage(), {workspace} = page;
        const houseTab = workspace.scenes.activeTab;
        await page.files.write(SHED, sceneWith(instanceOf(cabinet(), CABINET, IN_SCENE), IN_SCENE + HINGE_ID));
        await workspace.scenes.openScene(SHED);
        const shedTab = workspace.scenes.activeTab;
        await workspace.scenes.openScene(OTHER_PATH);
        await changePrefab(page, CABINET, withLoweredShelf);
        for (const tab of [houseTab, shedTab]) {
            await workspace.scenes.activate(tab);
            await settled(page);
            expect([await positionOf(page, "Shelf"), await overridesOf(page)]).toEqual([SHELF_LOWERED, []]);
        }
    });

    test("a new child never takes over the overrides of a deleted one, also in a scene that was closed in between", async () => {
        const page = await housePage(), {workspace} = page;
        await changePrefab(page, CABINET, withLampFirst);
        await moveTo(page, "Lamp", [0, 3, 0], [0, 9, 0]);
        expect(await workspace.scenes.save()).toBe(true);
        await workspace.scenes.openScene(OTHER_PATH);
        const [houseTab] = workspace.scenes.tabs.tabs;
        await workspace.scenes.closeTab(houseTab);

        await workspace.scenes.openPrefab(CABINET);
        await workspace.destroy([await entityNamed(page, "Lamp")]);
        expect(await workspace.scenes.save()).toBe(true);
        await workspace.scenes.closeTab(workspace.scenes.activeTab);
        await workspace.scenes.openPrefab(CABINET);
        await workspace.createEmpty(await entityNamed(page, "Cabinet"));
        await workspace.rename(await entityNamed(page, "Entity"), "Vase");
        expect(await workspace.scenes.save()).toBe(true);
        expect(parseSceneDocument(await page.files.readText(CABINET)).entities.find(({name}) => name === "Vase")?.id).toBe(VASE_ID);

        await workspace.scenes.openScene(HOUSE);
        await settled(page);
        expect([await childNames(page, "Cabinet"), await overridesOf(page), await positionOf(page, "Vase")]).toEqual([["Door", "Shelf", "Vase"], [], [0, 0, 0]]);
        expect(page.notices.filter(notice => notice.startsWith("warn"))).toEqual([
            `warn: "Lamp" was removed from "Cabinet", as ${CABINET} no longer has it, along with its overrides (LocalPosition.xyz)`,
        ]);
    });

    test("instances saved without prefab ids are named in one warning and left alone until they are reverted", async () => {
        const withoutIds = instanceOf(cabinet(), CABINET, IN_SCENE);
        withoutIds[0].components.PrefabInstance = {sourcePath: CABINET, overrides: ["0/LocalPosition.xyz"]};
        const page = await pageWith({[CABINET]: textOf(withLampFirst(cabinet())), [HOUSE]: sceneWith(withoutIds, IN_SCENE + HINGE_ID)});
        await page.workspace.scenes.openScene(HOUSE);
        await settled(page);
        expect(page.notices.filter(notice => notice.startsWith("warn"))).toEqual([
            `warn: Prefab instances in ${HOUSE} without prefab ids do not follow their prefabs: "Cabinet". Revert them to their prefab or place them again.`,
        ]);
        await page.workspace.updateInstancesOf([CABINET]);
        expect([await childNames(page, "Cabinet"), await overridesOf(page)]).toEqual([["Door", "Shelf"], ["0/LocalPosition.xyz"]]);
        await page.workspace.revertPrefab(await entityNamed(page, "Cabinet"));
        expect([await childNames(page, "Cabinet"), await overridesOf(page)]).toEqual([["Lamp", "Door", "Shelf"], []]);
    });

    test("a prefab that changes while the game runs reaches the scene's instances after Stop", async () => {
        const page = await housePage(), {harnessed, workspace} = page;
        await ask(harnessed, {op: "setMode", mode: "play"});
        workspace.applyServiceState({mode: "play"});
        await changePrefab(page, CABINET, withLoweredShelf);
        expect(await positionOf(page, "Shelf")).toEqual(SHELF_START);
        await ask(harnessed, {op: "setMode", mode: "edit"});
        workspace.applyServiceState({mode: "edit"});
        await settled(page);
        expect([await positionOf(page, "Shelf"), await overridesOf(page)]).toEqual([SHELF_LOWERED, []]);
    });
});

describe("a prefab instance inside another prefab", () => {
    async function roomPage(): Promise<NotedPage> {
        const page = await pageWith({
            [CABINET]: textOf(cabinet()),
            [ROOM]: textOf(room()),
        });
        const placed = await pageScene(page);
        await page.files.write(HOUSE, placed);
        await page.workspace.scenes.openScene(HOUSE);
        await settled(page);
        return page;
    }

    async function pageScene(page: Page): Promise<string> {
        await page.workspace.instantiateAsset(ROOM, {target: {parent: null, before: null}});
        const {entity} = await ask(page.harnessed, {op: "createEntity", name: "Switch"});
        await ask(page.harnessed, {op: "addComponent", entity, typeName: "Lever", values: {opens: await entityNamed(page, "Hinge"), force: 1}});
        return savedText(page);
    }

    test("the inner prefab's reordered and inserted children reach it, with an override and a link on a child kept", async () => {
        const page = await roomPage();
        await moveTo(page, "Hinge", HINGE_START, HINGE_MOVED);
        expect([await overridesOf(page), await overridesOf(page, "Room")]).toEqual([["3/LocalPosition.xyz"], [`${NESTED + HINGE_ID}/LocalPosition.xyz`]]);
        await changePrefab(page, CABINET, withLampFirst);
        expect([await childNames(page, "Cabinet"), await overridesOf(page)]).toEqual([["Lamp", "Door", "Shelf"], ["3/LocalPosition.xyz"]]);
        await expectHingeKept(page);
        await changePrefab(page, CABINET, document => documentOf(document.entities.filter(({id}) => id !== SHELF_ID)));
        expect(await childNames(page, "Cabinet")).toEqual(["Lamp", "Door"]);
        await expectHingeKept(page);
    });

    test("the outer prefab, once it follows the inner one too, adds nothing twice, and its own changes arrive", async () => {
        const page = await roomPage(), {workspace} = page;
        await moveTo(page, "Hinge", HINGE_START, HINGE_MOVED);
        await changePrefab(page, CABINET, withLampFirst);
        const houseTab = workspace.scenes.activeTab;
        await workspace.scenes.openPrefab(ROOM);
        await settled(page);
        expect(await childNames(page, "Cabinet")).toEqual(["Lamp", "Door", "Shelf"]);
        await workspace.rename(await entityNamed(page, "Shelf"), "Board");
        expect(await workspace.scenes.save()).toBe(true);
        await workspace.scenes.activate(houseTab);
        await settled(page);
        expect(await childNames(page, "Cabinet")).toEqual(["Lamp", "Door", "Board"]);
        expect((await namesInWorld(page)).filter(name => name === "Lamp").length).toBe(1);
        expect([await overridesOf(page), await overridesOf(page, "Room")]).toEqual([["3/LocalPosition.xyz", "4/@name"], [`${NESTED + HINGE_ID}/LocalPosition.xyz`]]);
        await expectHingeKept(page);
        const details = await ask(page.harnessed, {op: "getEntity", entity: await entityNamed(page, "Cabinet")});
        const listed = fieldsOf(details, "PrefabInstance")?.entities as readonly {readonly entity: Entity | null, readonly id: number}[];
        expect(listed.map(({entity, id}) => [entity === null ? null : nameOf(page, entity), id])).toEqual([["Cabinet", 1], ["Door", 2], ["Hinge", 3], ["Board", 4], ["Lamp", 5]]);
    });
});
