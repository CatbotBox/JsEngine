import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import type {EditorSystemNode} from "../editorProtocol";
import type {ProjectEntry, ProjectFileSystem} from "../project/projectFileSystem";
import {editorSessionOf} from "./editorSession";
import type {EditorSession, EntityRemap} from "./editorSession";
import {EditorWorkspace} from "./editorWorkspace";
import type {WorkspaceTopic} from "./editorWorkspace";
import {memoryWorkspaceServices} from "./editorWorkspaceTestHarness";
import {FakeSystemsEditorWorld} from "./fakeSystemsEditorWorld";

const PROJECT = {name: "Systems fixture", startScene: null};
const NO_ENTRIES: readonly ProjectEntry[] = [];
const FILES = {rootLabel: "fixture", list: () => Promise.resolve(NO_ENTRIES)} as unknown as ProjectFileSystem;
const NO_REMAP: EntityRemap = new Map();
const NO_EVENTS = {onEvent: () => () => undefined};
const SHOWN = true;
const HIDDEN = false;
const SETTLE_MS = 0;
const RUNNING = {enabled: true, running: true, suspendedWhileEditing: false};
const FILE_ENTRY: ProjectEntry = {kind: "file", path: "scenes/main.scene.json"} as ProjectEntry;

const SYSTEMS: readonly EditorSystemNode[] = [
    {name: "InputSystem", depth: 0, isGroup: false, ...RUNNING},
    {name: "TranslationSystemGroup", depth: 0, isGroup: true, ...RUNNING},
    {name: "LocalToWorldSystem", depth: 1, isGroup: false, ...RUNNING},
];

const workspaces: EditorWorkspace[] = [];

afterEach(() => {
    for (const workspace of workspaces.splice(0)) workspace.stop();
});

function sessionOver(world: FakeSystemsEditorWorld): EditorSession {
    return editorSessionOf({client: world.client, events: NO_EVENTS}, {files: FILES, project: PROJECT});
}

function worldWith(systems: readonly EditorSystemNode[]): FakeSystemsEditorWorld {
    const world = new FakeSystemsEditorWorld();
    world.systems = systems;
    return world;
}

function workspaceOver(world: FakeSystemsEditorWorld): EditorWorkspace {
    const workspace = new EditorWorkspace(sessionOver(world), memoryWorkspaceServices());
    workspaces.push(workspace);
    return workspace;
}

function settle(): Promise<void> {
    return new Promise(done => setTimeout(done, SETTLE_MS));
}

function opsOf(world: FakeSystemsEditorWorld): string[] {
    return world.requests.map(request => request.op);
}

function countEmits(workspace: EditorWorkspace, topic: WorkspaceTopic): () => number {
    let count = 0;
    workspace.on(topic, () => count++);
    return () => count;
}

describe("system selection in the workspace", () => {
    test("selecting a system keeps the selected entities, and selecting them again clears the system without announcing a selection change", () => {
        const world = worldWith(SYSTEMS);
        const entity = world.add("entity");
        const workspace = workspaceOver(world);
        workspace.select([entity]);
        const selectionEmits = countEmits(workspace, "selection");
        workspace.selectSystem("InputSystem");
        expect([workspace.selectedSystem, workspace.selection]).toEqual(["InputSystem", [entity]]);
        workspace.select([entity]);
        expect([workspace.selectedSystem, workspace.selection, selectionEmits()]).toEqual([undefined, [entity], 0]);
        const other = world.add("other");
        workspace.selectSystem("InputSystem");
        workspace.select([other]);
        expect([workspace.selectedSystem, workspace.selection, selectionEmits()]).toEqual([undefined, [other], 1]);
    });

    test("inspecting a file clears the system and the entities, and selecting a system clears the file", () => {
        const world = worldWith(SYSTEMS);
        const entity = world.add("entity");
        const workspace = workspaceOver(world);
        workspace.select([entity]);
        workspace.selectSystem("InputSystem");
        workspace.inspectFile(FILE_ENTRY);
        expect([workspace.selectedSystem, workspace.selection, workspace.inspectedFile]).toEqual([undefined, [], FILE_ENTRY]);
        workspace.selectSystem("InputSystem");
        expect(workspace.inspectedFile).toBeUndefined();
    });

    test("an entity's systems are fetched only while the Entity Systems panel is shown", async () => {
        const world = worldWith(SYSTEMS);
        const entity = world.add("entity");
        const workspace = workspaceOver(world);
        workspace.select([entity]);
        await settle();
        expect([opsOf(world).includes("getEntitySystems"), workspace.selectionDetails.systems]).toEqual([false, undefined]);
        workspace.showEntitySystemsPanel(SHOWN);
        await settle();
        expect([opsOf(world).includes("getEntitySystems"), workspace.selectionDetails.systems]).toEqual([true, {systems: []}]);
        workspace.showEntitySystemsPanel(HIDDEN);
        world.requests.length = 0;
        workspace.refresh.refreshAll();
        await settle();
        expect([opsOf(world).includes("getEntitySystems"), workspace.selectionDetails.systems]).toEqual([false, undefined]);
    });

    test("selecting a system fetches its details and announces the selection and the details", async () => {
        const world = worldWith(SYSTEMS);
        const workspace = workspaceOver(world);
        const selectedEmits = countEmits(workspace, "selectedSystem");
        workspace.selectSystem("TranslationSystemGroup");
        expect(selectedEmits()).toBe(1);
        await settle();
        expect(workspace.systems.details?.name).toBe("TranslationSystemGroup");
        expect(selectedEmits()).toBe(2);
        expect(opsOf(world).filter(op => op === "getSystem").length).toBe(1);
    });

    test("the tree is fetched only while it is shown or a group is selected, and an unchanged tree is not announced again", async () => {
        const world = worldWith(SYSTEMS);
        const workspace = workspaceOver(world);
        const treeEmits = countEmits(workspace, "systems");
        workspace.systems.poll();
        await settle();
        expect(opsOf(world).includes("listSystems")).toBe(false);
        workspace.systems.showTree(SHOWN);
        await settle();
        workspace.systems.poll();
        await settle();
        expect(opsOf(world).filter(op => op === "listSystems").length).toBe(2);
        expect([treeEmits(), workspace.systems.tree?.length]).toEqual([1, SYSTEMS.length]);
        workspace.systems.showTree(HIDDEN);
        world.requests.length = 0;
        workspace.selectSystem("InputSystem");
        await settle();
        workspace.systems.poll();
        await settle();
        expect(opsOf(world)).toEqual(["getSystem", "getSystem"]);
        workspace.selectSystem("TranslationSystemGroup");
        await settle();
        expect(opsOf(world).includes("listSystems")).toBe(true);
    });

    test("a system that is gone is dropped from the selection without reporting an error", async () => {
        const workspace = workspaceOver(worldWith(SYSTEMS));
        workspace.selectSystem("RemovedSystem");
        await settle();
        expect(workspace.selectedSystem).toBeUndefined();
        expect(workspace.status.text).toBe("");
    });

    test("a hot reload keeps the selected system while the new world has it and drops it otherwise", async () => {
        const workspace = workspaceOver(worldWith(SYSTEMS));
        workspace.selectSystem("LocalToWorldSystem");
        await settle();
        const kept = worldWith(SYSTEMS);
        const keeping = sessionOver(kept), dropping = sessionOver(worldWith(SYSTEMS.slice(0, 1)));
        workspace.scenes.carriedInto(keeping);
        await workspace.replaceSession(keeping, NO_REMAP);
        await settle();
        expect(workspace.selectedSystem).toBe("LocalToWorldSystem");
        expect(opsOf(kept).includes("getSystem")).toBe(true);
        workspace.scenes.carriedInto(dropping);
        await workspace.replaceSession(dropping, NO_REMAP);
        await settle();
        expect(workspace.selectedSystem).toBeUndefined();
        expect(workspace.status.text).toBe("");
    });
});
