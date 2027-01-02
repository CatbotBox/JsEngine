import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {Component} from "../../../engine/core";
import {PROJECT_MANIFEST_FILE} from "../../../engine/project/projectManifest";
import {componentSchema} from "../../../engine/scene";
import {CollabRole} from "../../project/collabProtocol";
import {CollabRoom} from "../../project/collabRoom";
import {CollabTestLink, TEST_SESSION_URL} from "../../project/collabTestLink";
import {HttpProjectFileSystem} from "../../project/httpProjectFileSystem";
import {projectApiUrl} from "../../project/projectServerApi";
import {ServerEventStream} from "../../project/serverEvents";
import {CollabSession} from "../../model/collabSession";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {RecordingEditorPrompts} from "../../model/editorWorkspaceTestHarness";
import {FAKE_PROJECT_ID, FakeProjectServer} from "../../model/fakeProjectServer";
import {leftEditsText, othersEditText, savedFirstText, stepsLostText} from "../../model/fileMoveQuestion";
import {ProjectPanel} from "../../model/projectPanel";
import type {WorkspaceCollaborationFactory} from "../../model/workspaceCollaboration";
import {ask, byName, disposeEditorWorlds, editorWorld, fieldsOf, LEVEL_PATH, OTHER_PATH, savedSceneText, waitUntil, workspaceOver} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

const SKIN = "art/hero.png";
const NEW_SKIN = "art/player.png";
const SKIN_PREFAB = "prefabs/hat.prefab.json";
const TUNING = "data/tuning.asset.json";
const ARENA_PATH = "scenes/arena.scene.json";
const EVENT_RETRY_DELAY_MS = 5;
const NOT_OPEN = undefined;

class Skin extends Component {
    public static readonly schema = componentSchema(Skin, "Skin").string("picture").build();

    public picture = "";
}

interface Editor {
    readonly harnessed: Harnessed;
    readonly workspace: EditorWorkspace;
    readonly session: CollabSession;
    readonly prompts: RecordingEditorPrompts;
    readonly panel: ProjectPanel;
}

interface SharedProject {
    readonly server: FakeProjectServer;
    readonly room: CollabRoom;
}

const cleanups: (() => void)[] = [];

afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
    disposeEditorWorlds();
});

function skinned(name: string, picture: string) {
    return {name, components: {LocalPosition: {xyz: [0, 0, 0]}, Skin: {picture}}};
}

function sharedProject(): SharedProject {
    const server = new FakeProjectServer(), room = server.room = new CollabRoom();
    const texts = {
        [PROJECT_MANIFEST_FILE]: JSON.stringify({name: "Game", startScene: LEVEL_PATH}),
        [LEVEL_PATH]: savedSceneText(skinned("Hero", SKIN), skinned("Rival", "art/rival.png")),
        [OTHER_PATH]: savedSceneText(skinned("Shadow", SKIN)),
        [TUNING]: `{"skin": "${SKIN}"}`,
        [SKIN]: "png",
    };
    for (const [path, text] of Object.entries(texts)) server.files.set(path, new TextEncoder().encode(text));
    return {server, room};
}

async function join({server, room}: SharedProject, name: string, role: CollabRole = CollabRole.Editor): Promise<Editor> {
    const events = new ServerEventStream(projectApiUrl(`${FAKE_PROJECT_ID}/events`), {fetch: server.fetch, retryDelayMs: EVENT_RETRY_DELAY_MS});
    const files = new HttpProjectFileSystem({projectId: FAKE_PROJECT_ID, rootLabel: "game", fetch: server.fetch, events});
    const harnessed = editorWorld(undefined, {readProjectText: path => files.readText(path), register: registry => registry.registerComponentClass(Skin)});
    let session: CollabSession | undefined;
    const collaboration: WorkspaceCollaborationFactory = {attach: workspace => session = new CollabSession(workspace, {transport: new CollabTestLink(room, {role}), url: () => TEST_SESSION_URL, name})};
    const prompts = new RecordingEditorPrompts(), workspace = workspaceOver(harnessed, {files, startScene: LEVEL_PATH, prompts}, {collaboration, role});
    const documents = {changed: () => ({workspace, blueprints: NOT_OPEN, dataAssets: NOT_OPEN, code: NOT_OPEN, settings: NOT_OPEN}), saveAll: async () => void await workspace.scenes.saveAll()};
    const panel = new ProjectPanel(workspace, {prompts, documents, openBlueprint: () => undefined, openCode: () => undefined});
    cleanups.push(() => {
        panel.dispose();
        events.close();
    });
    await session!.whenConnected();
    await workspace.loadSchemas();
    await workspace.scenes.openStartScene();
    panel.bind();
    await panel.reload();
    prompts.textAnswer = "player.png";
    prompts.choiceAnswer = "update";
    return {harnessed, workspace, session: session!, prompts, panel};
}

async function settled(...editors: readonly Editor[]): Promise<void> {
    for (const {workspace, session} of [...editors, ...editors]) {
        await workspace.run(async () => undefined);
        expect(await waitUntil(() => session.idle)).toBe(true);
    }
}

async function pictureOf({harnessed}: Editor, name: string): Promise<unknown> {
    const listed = byName((await ask(harnessed, {op: "listEntities"})).entities, name);
    return listed === undefined ? undefined : fieldsOf(await ask(harnessed, {op: "getEntity", entity: listed.entity}), "Skin")?.picture;
}

async function renameEntity({harnessed, workspace}: Editor, name: string, changed: string): Promise<void> {
    await workspace.rename(byName((await ask(harnessed, {op: "listEntities"})).entities, name)!.entity, changed);
}

async function showsPicture(editor: Editor, name: string, picture: string): Promise<boolean> {
    for (let attempt = 0; attempt < 50; attempt++) {
        await settled(editor);
        if (await pictureOf(editor, name) === picture) return true;
    }
    return false;
}

async function announceUnsaved({room}: SharedProject, {session, workspace}: Editor, paths: readonly string[]): Promise<void> {
    workspace.setUnsavedFiles(paths);
    expect(await waitUntil(() => room.members.find(({id}) => id === session.selfIdOrNone)?.presence.unsavedFiles.join() === paths.join())).toBe(true);
}

function saysSavedMeanwhile({workspace}: Editor): boolean {
    return workspace.consoleLog.entries.some(({text}) => text.includes("saved by a collaborator meanwhile"));
}

function lastMessage({prompts}: Editor): string {
    return prompts.askedChoices[prompts.askedChoices.length - 1].message;
}

describe("renaming files in a shared session", () => {
    test("everybody's scene names the new file, edits still reach everybody afterwards, and undo brings all of it back", async () => {
        const project = sharedProject(), ana = await join(project, "Ana"), ben = await join(project, "Ben"), gus = await join(project, "Gus", CollabRole.Guest);
        await settled(ana, ben, gus);
        await ana.panel.rename(SKIN);
        expect([await pictureOf(ana, "Hero"), await showsPicture(ben, "Hero", NEW_SKIN), await showsPicture(gus, "Hero", NEW_SKIN)]).toEqual([NEW_SKIN, true, true]);
        await renameEntity(ben, "Rival", "Foe");
        await settled(ana, ben);
        expect([await showsPicture(ana, "Foe", "art/rival.png"), await showsPicture(gus, "Foe", "art/rival.png")]).toEqual([true, true]);
        await ben.workspace.scenes.save();
        await settled(ana, ben);
        await ana.workspace.undoLast();
        expect([await pictureOf(ana, "Hero"), await pictureOf(ana, "Foe"), await showsPicture(ben, "Hero", SKIN), await showsPicture(gus, "Hero", SKIN), project.server.files.has(SKIN)]).toEqual([SKIN, "art/rival.png", true, true, true]);
    });

    test("undone at once, the scenes are as they were and still shared, also with somebody who joins later", async () => {
        const project = sharedProject(), ana = await join(project, "Ana"), ben = await join(project, "Ben");
        await settled(ana, ben);
        await ana.panel.rename(SKIN);
        expect(await showsPicture(ben, "Hero", NEW_SKIN)).toBe(true);
        await ana.workspace.undoLast();
        expect([await pictureOf(ana, "Hero"), await showsPicture(ben, "Hero", SKIN)]).toEqual([SKIN, true]);
        await renameEntity(ben, "Rival", "Foe");
        await settled(ana, ben);
        const late = await join(project, "Cy");
        await settled(late);
        expect(await Promise.all([ana, ben, late].map(each => pictureOf(each, "Foe")))).toEqual(["art/rival.png", "art/rival.png", "art/rival.png"]);
        expect([ana, ben, late].map(saysSavedMeanwhile)).toEqual([false, false, false]);
    });

    test("placed prefabs that use the file follow it without leaving unsaved edits, so it can be undone", async () => {
        const project = sharedProject(), ana = await join(project, "Ana"), ben = await join(project, "Ben"), saved = [SKIN_PREFAB, LEVEL_PATH];
        project.server.files.set(SKIN_PREFAB, new TextEncoder().encode(savedSceneText(skinned("Hat", SKIN))));
        await ana.workspace.instantiateAsset(SKIN_PREFAB, {target: {parent: null, before: null}});
        await ana.workspace.scenes.save();
        await settled(ana, ben);
        const before = saved.map(path => project.server.text(path));
        await ana.panel.rename(SKIN);
        expect([await pictureOf(ana, "Hat"), await showsPicture(ben, "Hat", NEW_SKIN)]).toEqual([NEW_SKIN, true]);
        await settled(ana, ben);
        expect([project.room.loggedOperationCount(LEVEL_PATH), ana.workspace.scenes.dirty, ben.workspace.scenes.dirty]).toEqual([0, false, false]);
        await ana.workspace.undoLast();
        expect([await pictureOf(ana, "Hat"), await showsPicture(ben, "Hat", SKIN), saved.map(path => project.server.text(path))]).toEqual([SKIN, true, before]);
    });

    test("is refused while somebody else has unsaved edits in a scene that uses the file, naming who and where, before anything is asked; also for undo", async () => {
        const project = sharedProject(), ana = await join(project, "Ana"), ben = await join(project, "Ben");
        await settled(ana, ben);
        await renameEntity(ben, "Rival", "Foe");
        await settled(ana, ben);
        await ana.panel.rename(SKIN);
        expect([ana.prompts.askedChoices.length, ana.workspace.status?.text, project.server.files.has(SKIN)]).toEqual([0, othersEditText([`Ben in ${LEVEL_PATH}`]), true]);
        await ben.workspace.scenes.save();
        await settled(ana, ben);
        await ana.panel.rename(SKIN);
        expect([await pictureOf(ana, "Hero"), await showsPicture(ben, "Hero", NEW_SKIN)]).toEqual([NEW_SKIN, true]);
        await renameEntity(ben, "Foe", "Rival");
        await announceUnsaved(project, ben, [TUNING]);
        await settled(ana, ben);
        await ana.workspace.undoLast();
        expect([ana.workspace.status?.text, project.server.files.has(NEW_SKIN)]).toEqual([othersEditText([`Ben in ${LEVEL_PATH}, ${TUNING}`]), true]);
        await announceUnsaved(project, ben, []);
        await ben.workspace.scenes.save();
        await settled(ana, ben);
        await ana.workspace.undoLast();
        expect([await pictureOf(ana, "Hero"), project.server.files.has(SKIN)]).toEqual([SKIN, true]);
    });

    test("is refused while somebody else has an unsaved data asset, blueprint or settings file that uses it", async () => {
        const project = sharedProject(), ana = await join(project, "Ana"), ben = await join(project, "Ben");
        await settled(ana, ben);
        await announceUnsaved(project, ben, ["data/free.asset.json", TUNING]);
        await ana.panel.rename(SKIN);
        expect([ana.workspace.status?.text, project.server.files.has(SKIN)]).toEqual([othersEditText([`Ben in ${TUNING}`]), true]);
        await announceUnsaved(project, ben, []);
        await ana.panel.rename(SKIN);
        expect(project.server.files.has(NEW_SKIN)).toBe(true);
    });

    test("one's own unsaved edits are saved first, for everybody", async () => {
        const project = sharedProject(), ana = await join(project, "Ana"), ben = await join(project, "Ben");
        await settled(ana, ben);
        await renameEntity(ana, "Rival", "Foe");
        await settled(ana, ben);
        await ana.panel.rename(SKIN);
        expect(lastMessage(ana)).toBe(`Rename ${SKIN} to player.png? ${savedFirstText(LEVEL_PATH)} ${stepsLostText(["level"])}`);
        expect([await pictureOf(ana, "Hero"), await showsPicture(ben, "Hero", NEW_SKIN), await showsPicture(ben, "Foe", "art/rival.png")]).toEqual([NEW_SKIN, true, true]);
        expect([ana.workspace.scenes.dirty, ben.workspace.scenes.dirty]).toEqual([false, false]);
    });

    test("somebody's edits are found when they were made during the question too", async () => {
        const project = sharedProject(), ana = await join(project, "Ana"), ben = await join(project, "Ben");
        await settled(ana, ben);
        ana.prompts.askForChoice = async () => {
            await renameEntity(ben, "Rival", "Foe");
            await settled(ben);
            return "update" as never;
        };
        await ana.panel.rename(SKIN);
        expect([ana.workspace.status?.text, project.server.files.has(SKIN)]).toEqual([othersEditText([`Ben in ${LEVEL_PATH}`]), true]);
    });

    test("unsaved edits of somebody who left are saved with the scene when it is open here, else they have to be saved first", async () => {
        const project = sharedProject(), ana = await join(project, "Ana"), ben = await join(project, "Ben");
        await settled(ana, ben);
        await ben.workspace.scenes.openScene(OTHER_PATH);
        await renameEntity(ben, "Shadow", "Ghost");
        await settled(ana, ben);
        ben.session.detach();
        expect(await waitUntil(() => ana.session.members.length === 1)).toBe(true);
        await ana.panel.rename(SKIN);
        expect([ana.workspace.status?.text, project.server.files.has(SKIN)]).toEqual([leftEditsText([OTHER_PATH]), true]);
        await ana.workspace.scenes.openScene(OTHER_PATH);
        await settled(ana);
        expect(await pictureOf(ana, "Ghost")).toBe(SKIN);
        await ana.panel.rename(SKIN);
        expect([await pictureOf(ana, "Ghost"), project.server.text(OTHER_PATH)?.includes("Ghost")]).toEqual([NEW_SKIN, true]);
    });

    test("an open scene that is renamed itself stays shared under its new path", async () => {
        const project = sharedProject(), ana = await join(project, "Ana"), ben = await join(project, "Ben");
        await settled(ana, ben);
        await renameEntity(ana, "Hero", "Champion");
        await ana.workspace.scenes.save();
        await settled(ana, ben);
        ana.prompts.textAnswer = "arena.scene.json";
        await ana.panel.rename(LEVEL_PATH);
        expect(lastMessage(ana)).toBe(`Rename ${LEVEL_PATH} to arena.scene.json? ${stepsLostText(["level"])}`);
        expect(await waitUntil(() => ben.workspace.scenes.activeTab.main?.path === ARENA_PATH)).toBe(true);
        await settled(ana, ben);
        await renameEntity(ben, "Rival", "Foe");
        await settled(ana, ben);
        expect([await pictureOf(ana, "Foe"), project.room.loggedOperationCount(ARENA_PATH), project.room.loggedOperationCount(LEVEL_PATH)]).toEqual(["art/rival.png", 1, 0]);
        await ana.workspace.scenes.save();
        await settled(ana, ben);
        await renameEntity(ana, "Foe", "Rival");
        await settled(ana, ben);
        expect([await pictureOf(ben, "Rival"), project.server.files.has(LEVEL_PATH), ben.workspace.scenes.startScene]).toEqual(["art/rival.png", false, ARENA_PATH]);
    });
});
