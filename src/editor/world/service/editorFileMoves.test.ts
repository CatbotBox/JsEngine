import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {Component} from "../../../engine/core";
import {PROJECT_MANIFEST_FILE} from "../../../engine/project/projectManifest";
import {componentSchema} from "../../../engine/scene";
import {RecordingEditorPrompts} from "../../model/editorWorkspaceTestHarness";
import {savedFirstText, stepsLostText} from "../../model/fileMoveQuestion";
import {projectTreeOf} from "../../model/memoryProjectTree";
import type {MemoryProjectTree} from "../../model/memoryProjectTree";
import {ProjectPanel} from "../../model/projectPanel";
import {ask, byName, disposeEditorWorlds, editorWorld, fieldsOf, LEVEL_PATH, OTHER_PATH, savedSceneText, workspaceOver} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";
import type {EditorWorkspace} from "../../model/editorWorkspace";

const SKIN = "art/hero.png";
const NEW_SKIN = "art/player.png";
const LEVEL_NAME = "level";
const KEEPS_NOTHING = undefined;

class Skin extends Component {
    public static readonly schema = componentSchema(Skin, "Skin").string("picture").build();

    public picture = "";
}

interface Page {
    readonly harnessed: Harnessed;
    readonly files: MemoryProjectTree;
    readonly workspace: EditorWorkspace;
    readonly prompts: RecordingEditorPrompts;
    readonly panel: ProjectPanel;
}

const panels: ProjectPanel[] = [];

afterEach(() => {
    for (const panel of panels.splice(0)) panel.dispose();
    disposeEditorWorlds();
});

function skinned(name: string, picture: string) {
    return {name, components: {LocalPosition: {xyz: [0, 0, 0]}, Skin: {picture}}};
}

async function openedPage(): Promise<Page> {
    const files = projectTreeOf({
        [PROJECT_MANIFEST_FILE]: JSON.stringify({name: "Game", startScene: LEVEL_PATH}),
        [LEVEL_PATH]: savedSceneText(skinned("Hero", SKIN), skinned("Rival", "art/rival.png")),
        [OTHER_PATH]: savedSceneText(skinned("Shadow", SKIN)),
        [SKIN]: "png",
        "art/rival.png": "png",
    });
    const harnessed = editorWorld(undefined, {readProjectText: path => files.readText(path), register: registry => registry.registerComponentClass(Skin)});
    const prompts = new RecordingEditorPrompts(), workspace = workspaceOver(harnessed, {files, startScene: LEVEL_PATH, prompts});
    await workspace.loadSchemas();
    await workspace.scenes.openStartScene();
    const documents = {changed: () => ({workspace, blueprints: KEEPS_NOTHING, dataAssets: KEEPS_NOTHING, code: KEEPS_NOTHING, settings: KEEPS_NOTHING}), saveAll: async () => void await workspace.scenes.saveAll()};
    const panel = new ProjectPanel(workspace, {prompts, documents, openBlueprint: () => undefined, openCode: () => undefined});
    panels.push(panel);
    panel.bind();
    await panel.reload();
    prompts.textAnswer = "player.png";
    return {harnessed, files, workspace, prompts, panel};
}

async function pictureOf({harnessed}: Page, name: string): Promise<unknown> {
    const listed = byName((await ask(harnessed, {op: "listEntities"})).entities, name);
    return listed === undefined ? undefined : fieldsOf(await ask(harnessed, {op: "getEntity", entity: listed.entity}), "Skin")?.picture;
}

async function renameEntity({harnessed, workspace}: Page, name: string, changed: string): Promise<void> {
    await workspace.rename(byName((await ask(harnessed, {op: "listEntities"})).entities, name)!.entity, changed);
}

function lastMessage({prompts}: Page): string {
    return prompts.askedChoices[prompts.askedChoices.length - 1].message;
}

describe("renaming a file that open scenes use", () => {
    test("the shown scene and one in another tab name the new file; undo brings both back and redo repeats it", async () => {
        const page = await openedPage(), {files, workspace, prompts, panel} = page, {scenes} = workspace;
        await scenes.openScene(OTHER_PATH);
        const [first, second] = scenes.tabs.tabs;
        await scenes.activate(first);
        prompts.choiceAnswer = "update";
        await panel.rename(SKIN);
        expect([await pictureOf(page, "Hero"), await pictureOf(page, "Rival"), files.text(OTHER_PATH)?.includes(NEW_SKIN), scenes.dirty]).toEqual([NEW_SKIN, "art/rival.png", true, false]);
        await scenes.activate(second);
        expect(await pictureOf(page, "Shadow")).toBe(NEW_SKIN);

        await workspace.undoLast();
        expect(await pictureOf(page, "Shadow")).toBe(NEW_SKIN);
        await scenes.activate(first);
        await workspace.undoLast();
        expect([await pictureOf(page, "Hero"), files.files.has(SKIN), files.files.has(NEW_SKIN), workspace.undo.redoLabel]).toEqual([SKIN, true, false, "Rename"]);
        await workspace.redoLast();
        expect([await pictureOf(page, "Hero"), files.files.has(NEW_SKIN), workspace.undo.undoLabel]).toEqual([NEW_SKIN, true, "Rename"]);
    });

    test("the question names an open scene that loses undo steps, and only while it has some; the rename itself is undone after them", async () => {
        const page = await openedPage(), {workspace, prompts, panel} = page;
        await panel.rename(SKIN);
        expect(lastMessage(page)).toBe(`Rename ${SKIN} to player.png?`);
        await renameEntity(page, "Rival", "Foe");
        await workspace.scenes.save();
        await panel.rename(SKIN);
        expect(lastMessage(page)).toBe(`Rename ${SKIN} to player.png? ${stepsLostText([LEVEL_NAME])}`);
        prompts.choiceAnswer = "update";
        await panel.rename(SKIN);
        expect(workspace.undo.depth).toBe(1);
        await workspace.undoLast();
        expect([await pictureOf(page, "Hero"), await pictureOf(page, "Foe"), workspace.undo.canUndo]).toEqual([SKIN, "art/rival.png", false]);
    });

    test("two renames after each other are both undone, though each reloads the scene", async () => {
        const page = await openedPage(), {files, workspace, prompts, panel} = page;
        prompts.choiceAnswer = "update";
        await panel.rename(SKIN);
        prompts.textAnswer = "enemy.png";
        await panel.rename("art/rival.png");
        expect([await pictureOf(page, "Hero"), await pictureOf(page, "Rival"), workspace.undo.depth]).toEqual([NEW_SKIN, "art/enemy.png", 2]);
        await workspace.undoLast();
        await workspace.undoLast();
        expect([await pictureOf(page, "Hero"), await pictureOf(page, "Rival"), files.files.has(SKIN)]).toEqual([SKIN, "art/rival.png", true]);
    });

    test("unsaved edits in a scene that uses the file are saved first, and nothing is written when the question is cancelled", async () => {
        const page = await openedPage(), {files, workspace, prompts, panel} = page;
        await renameEntity(page, "Rival", "Foe");
        const before = files.text(LEVEL_PATH);
        await panel.rename(SKIN);
        expect([lastMessage(page).includes(savedFirstText(LEVEL_PATH)), files.text(LEVEL_PATH) === before, workspace.scenes.dirty]).toEqual([true, true, true]);
        prompts.choiceAnswer = "update";
        await panel.rename(SKIN);
        expect([await pictureOf(page, "Hero"), await pictureOf(page, "Foe"), workspace.scenes.dirty]).toEqual([NEW_SKIN, "art/rival.png", false]);
        expect([files.text(LEVEL_PATH)?.includes("Foe"), files.text(LEVEL_PATH)?.includes(NEW_SKIN)]).toEqual([true, true]);
    });

    test("undo waits while a scene that would be rewritten has unsaved edits, says so and works once they are saved", async () => {
        const page = await openedPage(), {files, workspace, prompts, panel} = page, {scenes} = workspace;
        await scenes.openScene(OTHER_PATH);
        const [first, second] = scenes.tabs.tabs;
        await scenes.activate(first);
        prompts.choiceAnswer = "update";
        await panel.rename(SKIN);
        await scenes.activate(second);
        await renameEntity(page, "Shadow", "Ghost");
        await scenes.activate(first);
        await workspace.undoLast();
        expect([workspace.status, workspace.undo.undoLabel, files.files.has(NEW_SKIN)]).toEqual([{level: "error", text: `Save or revert ${OTHER_PATH} first; the change would be written over the unsaved changes`}, "Rename", true]);
        await scenes.activate(second);
        await scenes.save();
        await scenes.activate(first);
        await workspace.undoLast();
        expect([files.files.has(SKIN), files.text(OTHER_PATH)?.includes("Ghost"), files.text(OTHER_PATH)?.includes(SKIN)]).toEqual([true, true, true]);
    });
});
