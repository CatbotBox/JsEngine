import {Component, Resource} from "../../../engine/core";
import type {Entity} from "../../../engine/core";
import {NULL_ENTITY} from "../../../engine/core/entity";
import {PROJECT_MANIFEST_FILE} from "../../../engine/project/projectManifest";
import {componentSchema, resourceSchema, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../../engine/scene";
import type {SceneJsonObject, SceneJsonValue} from "../../../engine/scene";
import type {EditorSession} from "../../model/editorSession";
import {EditorWorkspace} from "../../model/editorWorkspace";
import {memoryWorkspaceServices} from "../../model/editorWorkspaceTestHarness";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {sceneContentOf} from "../../model/sceneContent";
import type {SceneContent} from "../../model/sceneContent";
import {HOLDS_NO_ENTITIES} from "../../model/undoStack";
import {ask, byName, disposeEditorWorlds, editorWorld, eventsOf, fieldsOf} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

export const LEVEL_PATH = "scenes/level.scene.json";
export const OTHER_PATH = "scenes/other.scene.json";
const POSITION = "LocalPosition";
const XYZ = "xyz";
const LEVEL_ID = 1, DOOR_ID = 2, HINGE_ID = 3, LEVER_ID = 4, GUARD_ID = 5;
const SCENE_START: readonly number[] = [0.1, 0.7, 0];
export const LEVER_START: readonly number[] = [2, -4, 0];
export const MOVED_ONCE: readonly number[] = [3, 0, 0];

export class Lever extends Component {
    public static readonly schema = componentSchema(Lever, "Lever").entity("opens").number("force").build();

    public opens: Entity = NULL_ENTITY;
    public force = 1;
}

export class Guard extends Component {
    public static readonly schema = componentSchema(Guard, "Guard").entity("watches", {nullable: false}).list("posts", {kind: "entity", nullable: true}).number("sight").build();

    public watches: Entity = NULL_ENTITY;
    public posts: Entity[] = [];
    public sight = 1;
}

export class Goal extends Resource {
    public static readonly schema = resourceSchema(Goal, "Goal").entity("target").build();

    public target: Entity = NULL_ENTITY;
}

export function sceneText(entities: readonly SceneJsonObject[], resources?: SceneJsonObject): string {
    return JSON.stringify({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [...entities], ...(resources === undefined ? {} : {resources})});
}

const LEVEL_TEXT = sceneText([
    {id: LEVEL_ID, name: "Level", enabled: true, components: {LocalPosition: {xyz: [...SCENE_START]}, LocalRotation: {xyzw: [0, 0, 0.25881904, 0.9659258]}, LocalScale: {xyz: [1.3, 0.7, 1]}}},
    {id: DOOR_ID, name: "Door", enabled: true, components: {LocalPosition: {xyz: [1, 0, 0]}, Parent: {entity: LEVEL_ID}, Lever: {opens: GUARD_ID, force: 2}}},
    {id: HINGE_ID, name: "Hinge", enabled: true, components: {LocalPosition: {xyz: [0, 1, 0]}, Parent: {entity: DOOR_ID}}},
    {id: LEVER_ID, name: "Lever", enabled: true, components: {LocalPosition: {xyz: [...LEVER_START]}, Lever: {opens: HINGE_ID, force: 5}}},
    {id: GUARD_ID, name: "Guard", enabled: true, components: {LocalPosition: {xyz: [5, 0, 0]}, Guard: {watches: LEVER_ID, posts: [DOOR_ID, LEVEL_ID, null, HINGE_ID], sight: 9}}},
], {Goal: {target: DOOR_ID}});

export const OTHER_TEXT = sceneText([{id: LEVEL_ID, name: "Elsewhere", enabled: true, components: {LocalPosition: {xyz: [0, 0, 0]}}}]);

export interface Page {
    readonly harnessed: Harnessed;
    readonly files: MemoryProjectTree;
    readonly workspace: EditorWorkspace;
}

const opened: EditorWorkspace[] = [];

export function disposePages(): void {
    for (const workspace of opened.splice(0)) workspace.stop();
    disposeEditorWorlds();
}

export async function openedPage(startScene: string | null = LEVEL_PATH): Promise<Page> {
    const files = new MemoryProjectTree();
    const harnessed = editorWorld(undefined, {
        readProjectText: path => files.readText(path),
        register: registry => {
            registry.registerComponentClass(Lever);
            registry.registerComponentClass(Guard);
            registry.registerResourceClass(Goal);
        },
    });
    await files.write(PROJECT_MANIFEST_FILE, JSON.stringify(startScene === null ? {name: "Game"} : {name: "Game", startScene}));
    await files.write(LEVEL_PATH, LEVEL_TEXT);
    await files.write(OTHER_PATH, OTHER_TEXT);
    const session: EditorSession = {client: harnessed.client, events: eventsOf(harnessed), files, project: {name: "Game", startScene}};
    const workspace = new EditorWorkspace(session, memoryWorkspaceServices());
    opened.push(workspace);
    await workspace.loadSchemas();
    await workspace.scenes.openStartScene();
    return {harnessed, files, workspace};
}

export async function entityNamed(page: Page, name: string): Promise<Entity> {
    return byName((await ask(page.harnessed, {op: "listEntities"})).entities, name)!.entity;
}

export async function componentOf(page: Page, name: string, typeName: string): Promise<{readonly [key: string]: unknown} | undefined> {
    return fieldsOf(await ask(page.harnessed, {op: "getEntity", entity: await entityNamed(page, name)}), typeName);
}

export async function moveTo(page: Page, name: string, before: readonly number[], after: readonly number[]): Promise<void> {
    const entity = await entityNamed(page, name);
    await page.workspace.setFields([{entity, typeName: POSITION, key: XYZ, before: [...before], after: [...after] as SceneJsonValue, entityShape: HOLDS_NO_ENTITIES}], "Move");
    await seeEdits(page);
}

export async function seeEdits(page: Page): Promise<void> {
    page.workspace.scenes.acceptListing(await ask(page.harnessed, {op: "listEntities"}));
}

export async function savedText(page: Page): Promise<string> {
    const {main} = page.workspace.scenes.activeTab;
    return (await ask(page.harnessed, {op: "saveScene", scene: {id: main!.sceneId!, path: main!.path}})).sceneText;
}

export async function savedContent(page: Page): Promise<SceneContent> {
    return await sceneContentOf(await savedText(page));
}
