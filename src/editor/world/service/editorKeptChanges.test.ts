import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {rejectionOf} from "../../../engine/testing/promises";
import {PROJECT_MANIFEST_FILE} from "../../../engine/project/projectManifest";
import {EditorWorkspace} from "../../model/editorWorkspace";
import {RecordingEditorPrompts} from "../../model/editorWorkspaceTestHarness";
import {FILE_CONFLICT_TITLE} from "../../model/fileConflicts";
import {ChangeKeeping, KEEP_INTERVAL_MS, KEEP_TIME_SHARE} from "../../model/changeKeeping";
import {KeptChangeRecords} from "../../model/keptChangeRecords";
import {KEPT_CHANGES_TITLE} from "../../model/keptChangesOffer";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {SharedSaves} from "../../model/sharedSavesTestHarness";
import type {OpenedSaves} from "../../model/sharedSavesTestHarness";
import {ask, byName, disposeEditorWorlds, editorWorld, entityNames, LEVEL_PATH, OTHER_PATH, placed, savedSceneText, workspaceOver} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

const PREFAB_PATH = "prefabs/enemy.prefab.json";
const PROJECT = {name: "Game", startScene: LEVEL_PATH};
const CLOSED_MS = Date.UTC(2026, 11, 23, 14, 32);

function sceneText(name: string): string {
    return savedSceneText(placed(name, 0));
}

interface Page {
    readonly harnessed: Harnessed;
    readonly workspace: EditorWorkspace;
    readonly prompts: RecordingEditorPrompts;
    readonly saves: OpenedSaves;
    readonly keeping: ChangeKeeping;
}

afterEach(disposeEditorWorlds);

class Project {
    public readonly files = new MemoryProjectTree();
    public readonly saves = new SharedSaves();
    public nowMs = CLOSED_MS;

    public async written(): Promise<this> {
        await this.files.write(PROJECT_MANIFEST_FILE, JSON.stringify(PROJECT));
        await this.files.write(LEVEL_PATH, sceneText("Level"));
        await this.files.write(OTHER_PATH, sceneText("Other"));
        await this.files.write(PREFAB_PATH, sceneText("Enemy"));
        return this;
    }

    public async opened(): Promise<Page> {
        const harnessed = editorWorld(), prompts = new RecordingEditorPrompts(), saves = await this.saves.opened();
        const workspace = workspaceOver(harnessed, {files: this.files, startScene: LEVEL_PATH, prompts});
        await workspace.loadSchemas();
        await workspace.scenes.openStartScene();
        const records = await KeptChangeRecords.of(saves.saveData, PROJECT.name);
        const documents = {workspace, blueprints: undefined, dataAssets: undefined, code: undefined, settings: undefined};
        return {harnessed, workspace, prompts, saves, keeping: new ChangeKeeping(records, {documents: () => documents, openSettings: () => undefined, now: () => this.nowMs})};
    }

    public async reloaded(page: Page): Promise<Page> {
        await this.leftForReload(page);
        return this.reopened(undefined);
    }

    public async leftForReload({keeping, saves}: Page): Promise<void> {
        await keeping.keepForReload();
        saves.program.ended = true;
    }

    public async kept({workspace, keeping, saves}: Page): Promise<void> {
        await workspace.markEditedScenes();
        await keeping.check();
        await saves.saveData.flush();
    }

    public async ended(page: Page): Promise<void> {
        await this.kept(page);
        page.saves.program.ended = true;
    }

    public async reopened(answer: unknown): Promise<Page> {
        const page = await this.opened();
        page.prompts.choiceAnswer = answer;
        await page.keeping.bringBack();
        await page.saves.saveData.flush();
        return page;
    }

    public get recordCount(): number {
        return this.saves.texts.texts.size;
    }
}

async function names({harnessed}: Page): Promise<(string | null)[]> {
    return (await entityNames(harnessed)).sort();
}

async function rename(page: Page, from: string, to: string): Promise<void> {
    const {entities} = await ask(page.harnessed, {op: "listEntities"});
    await page.workspace.rename(byName(entities, from)!.entity, to);
}

function labels({workspace}: Page): string[] {
    return workspace.scenes.tabs.tabs.map(tab => tab === workspace.scenes.activeTab ? `[${tab.label}]` : tab.label);
}

describe("a game that ends while its scene is read", () => {
    async function pageEndingWhenRead(project: Project): Promise<Page> {
        const page = await project.opened(), {client} = page.harnessed, forward = client.request.bind(client);
        await rename(page, "Level", "Changed");
        await page.workspace.markEditedScenes();
        client.request = request => {
            if (request.op === "readScene") client.close();
            return forward(request);
        };
        return page;
    }

    test("nobody is told that changes cannot be kept, for the next read may work again", async () => {
        const {keeping, workspace} = await pageEndingWhenRead(await new Project().written());
        await keeping.check();
        expect(workspace.consoleLog.entries.filter(entry => entry.text.includes("cannot be kept"))).toEqual([]);
    });

    test("a reload is refused, for the changes would be lost", async () => {
        const {keeping} = await pageEndingWhenRead(await new Project().written());
        expect((await rejectionOf(keeping.keepForReload())).message).toBe("a changed scene could not be read");
    });
});

describe("unsaved scene changes kept for a reload of the page", () => {
    test("a changed scene is changed again once the project is reopened, saves over its file without asking and is kept no longer", async () => {
        const project = await new Project().written(), before = await project.opened();
        await rename(before, "Level", "Changed");
        const after = await project.reloaded(before);
        expect([await names(after), labels(after), project.files.text(LEVEL_PATH)]).toEqual([["Changed"], ["[level *]"], sceneText("Level")]);
        expect(await after.workspace.scenes.save()).toBe(true);
        expect([labels(after), after.prompts.askedTitles, project.files.text(LEVEL_PATH)?.includes("Changed")]).toEqual([["[level]"], [], true]);
        const reopened = await project.reloaded(after);
        expect([await names(reopened), labels(reopened)]).toEqual([["Changed"], ["[level]"]]);
    });

    test("every changed tab comes back, untitled scenes and prefabs too, with the shown one shown; an unchanged tab does not", async () => {
        const project = await new Project().written(), before = await project.opened(), {scenes} = before.workspace;
        await scenes.newScene();
        await before.workspace.createEmpty(null);
        await scenes.openPrefab(PREFAB_PATH);
        await rename(before, "Enemy", "Boss");
        await scenes.openScene(OTHER_PATH);
        await scenes.activate(scenes.tabs.tabs[1]);
        expect(labels(before)).toEqual(["level", "[Untitled *]", "enemy *", "other"]);
        const untitled = await names(before), after = await project.reloaded(before);
        expect([labels(after), await names(after)]).toEqual([["level", "[Untitled *]", "enemy *"], untitled]);
        await after.workspace.scenes.activate(after.workspace.scenes.tabs.tabs[2]);
        expect([await names(after), after.workspace.scenes.activeTab.kind]).toEqual([["Boss"], "prefab"]);
    });

    test("a tab of several scenes comes back whole, with its active scene, its unchanged scene and its unloaded one", async () => {
        const project = await new Project().written();
        await project.files.write("scenes/third.scene.json", sceneText("Third"));
        const before = await project.opened(), {scenes} = before.workspace;
        await scenes.openSceneAdditive(OTHER_PATH);
        await scenes.openSceneAdditive("scenes/third.scene.json");
        await rename(before, "Other", "Changed");
        await scenes.setActiveScene(scenes.activeTab.scenes[1]);
        await scenes.unloadScene(scenes.activeTab.scenes[2], false);
        const after = await project.reloaded(before), tab = after.workspace.scenes.activeTab;
        expect(tab.scenes.map(({path, loaded, dirty}) => [path, loaded, dirty])).toEqual([[LEVEL_PATH, true, false], [OTHER_PATH, true, true], ["scenes/third.scene.json", false, false]]);
        expect([await names(after), after.workspace.scenes.activeEntry()?.path]).toEqual([["Changed", "Level"], OTHER_PATH]);
    });

    test("undoing a further change after the reload keeps the mark, for the scene still differs from its file", async () => {
        const project = await new Project().written(), before = await project.opened();
        await rename(before, "Level", "Changed");
        const after = await project.reloaded(before);
        await rename(after, "Changed", "Level");
        await after.workspace.undoLast();
        expect([await names(after), labels(after)]).toEqual([["Changed"], ["[level *]"]]);
    });

    test("a file changed on disk in between is not overwritten without asking", async () => {
        const project = await new Project().written(), before = await project.opened();
        await rename(before, "Level", "Changed");
        await project.leftForReload(before);
        await project.files.write(LEVEL_PATH, sceneText("Theirs"));
        const after = await project.reopened(undefined);
        expect([await names(after), labels(after)]).toEqual([["Changed"], ["[level *]"]]);
        expect(await after.workspace.scenes.save()).toBe(false);
        expect([after.prompts.askedTitles, project.files.text(LEVEL_PATH)]).toEqual([[FILE_CONFLICT_TITLE], sceneText("Theirs")]);
    });

    test("a changed scene whose file is gone comes back untitled", async () => {
        const project = await new Project().written(), before = await project.opened();
        await before.workspace.scenes.openScene(OTHER_PATH);
        await rename(before, "Other", "Changed");
        await project.leftForReload(before);
        await project.files.remove(OTHER_PATH);
        const after = await project.reopened(undefined);
        expect([labels(after), await names(after)]).toEqual([["level", "[Untitled *]"], ["Changed"]]);
    });
});

describe("unsaved scene changes an editor left when it ended", () => {
    test("they are offered with their time and names, come back unsaved without the old editor's undo, and saving ends their keeping", async () => {
        const project = await new Project().written(), before = await project.opened(), {scenes} = before.workspace;
        await rename(before, "Level", "Changed");
        await scenes.openPrefab(PREFAB_PATH);
        await rename(before, "Enemy", "Boss");
        await project.ended(before);
        const after = await project.reopened("all"), [{title, message}] = after.prompts.askedChoices;
        expect([title, message.includes(new Date(CLOSED_MS).toLocaleString()), message.includes(`${LEVEL_PATH}, ${PREFAB_PATH}`), message.includes("Changed on disk")]).toEqual([KEPT_CHANGES_TITLE, true, true, false]);
        expect([labels(after), await names(after), after.workspace.undo.canUndo, project.files.text(LEVEL_PATH)]).toEqual([["level *", "[enemy *]"], ["Boss"], false, sceneText("Level")]);
        expect(project.recordCount).toBe(1);
        await after.workspace.scenes.saveAll();
        await project.ended(after);
        expect([project.recordCount, (await project.reopened("all")).prompts.askedChoices]).toEqual([0, []]);
    });

    test("a hidden tab is kept without showing it, and the keeping counts neither as an edit nor as a save", async () => {
        const project = await new Project().written(), page = await project.opened(), {scenes} = page.workspace;
        await rename(page, "Level", "Changed");
        await scenes.openScene(OTHER_PATH);
        await rename(page, "Other", "Also");
        await project.kept(page);
        const changes = page.workspace.changesSeen();
        project.nowMs += KEEP_INTERVAL_MS;
        await project.kept(page);
        expect([page.workspace.changesSeen(), labels(page), await names(page), page.saves.program.writes]).toEqual([changes, ["level *", "[other *]"], ["Also"], 1]);
        const {editedSceneIds} = await ask(page.harnessed, {op: "listEntities"});
        expect(editedSceneIds.length).toBe(1);
    });

    test("a new edit is kept once the interval has passed, and at once when nothing is left to keep", async () => {
        const project = await new Project().written(), page = await project.opened();
        await rename(page, "Level", "First");
        await project.kept(page);
        await rename(page, "First", "Second");
        project.nowMs += KEEP_INTERVAL_MS - 1;
        await project.kept(page);
        expect(page.saves.program.writes).toBe(1);
        project.nowMs += 1;
        await project.kept(page);
        expect([page.saves.program.writes, [...project.saves.texts.texts.values()][0].includes("Second")]).toEqual([2, true]);
        await page.workspace.scenes.save();
        await project.kept(page);
        expect(project.recordCount).toBe(0);
    });

    test("the longer reading takes, the later the next one comes", async () => {
        const project = await new Project().written(), page = await project.opened(), slowMs = KEEP_INTERVAL_MS;
        const read = page.workspace.scenes.readEdits.bind(page.workspace.scenes);
        page.workspace.scenes.readEdits = async () => await read() * 0 + slowMs;
        await rename(page, "Level", "First");
        await project.kept(page);
        await rename(page, "First", "Second");
        project.nowMs += slowMs / KEEP_TIME_SHARE - 1;
        await project.kept(page);
        expect(page.saves.program.writes).toBe(1);
        project.nowMs += 1;
        await project.kept(page);
        expect(page.saves.program.writes).toBe(2);
    });

    test("cancelling asks again the next time, discarding does not", async () => {
        const project = await new Project().written(), before = await project.opened();
        await rename(before, "Level", "Changed");
        await project.ended(before);
        for (const answer of [undefined, "discard"]) {
            const page = await project.reopened(answer);
            expect([page.prompts.askedChoices.length, labels(page)]).toEqual([1, ["[level]"]]);
            await project.ended(page);
        }
        expect([project.recordCount, (await project.reopened("all")).prompts.askedChoices]).toEqual([0, []]);
    });

    test("a file changed on disk is named, can be left out, and what was left out is offered again", async () => {
        const project = await new Project().written(), before = await project.opened();
        await rename(before, "Level", "Changed");
        await before.workspace.scenes.openScene(OTHER_PATH);
        await rename(before, "Other", "Also");
        await project.ended(before);
        await project.files.write(LEVEL_PATH, sceneText("Theirs"));
        const after = await project.reopened("unchangedFiles"), [{message, choices}] = after.prompts.askedChoices;
        expect([message.includes(`Changed on disk since then: ${LEVEL_PATH}.`), choices.map(choice => choice.value)]).toEqual([true, ["unchangedFiles", "all", "discard"]]);
        expect([labels(after), await names(after)]).toEqual([["level", "[other *]"], ["Also"]]);
        await after.workspace.scenes.saveAll();
        await project.ended(after);
        const last = await project.reopened("all"), [{message: lastMessage, choices: lastChoices}] = last.prompts.askedChoices;
        expect([lastMessage.includes(OTHER_PATH), lastChoices.map(choice => choice.value)]).toEqual([false, ["all", "discard"]]);
        expect([await names(last), project.files.text(LEVEL_PATH)]).toEqual([["Changed"], sceneText("Theirs")]);
        last.prompts.choiceAnswer = undefined;
        expect([await last.workspace.scenes.save(), last.prompts.askedTitles.at(-1)]).toEqual([false, FILE_CONFLICT_TITLE]);
    });

    test("an editor that ended right after saving left nothing to bring back", async () => {
        const project = await new Project().written(), before = await project.opened();
        await rename(before, "Level", "Changed");
        await project.kept(before);
        await before.workspace.scenes.save();
        before.saves.program.ended = true;
        const after = await project.reopened("all");
        expect([after.prompts.askedChoices, project.recordCount, await names(after)]).toEqual([[], 0, ["Changed"]]);
    });

    test("each open editor keeps its own, and what an open one keeps is not offered", async () => {
        const project = await new Project().written(), first = await project.opened();
        await rename(first, "Level", "First");
        await project.kept(first);
        project.nowMs += KEEP_INTERVAL_MS;
        const second = await project.reopened("all");
        expect(second.prompts.askedChoices).toEqual([]);
        await rename(second, "Level", "Second");
        await project.kept(second);
        expect(project.recordCount).toBe(2);
        first.saves.program.ended = second.saves.program.ended = true;
        const asked = await project.reopened(undefined);
        expect(asked.prompts.askedChoices.length).toBe(1);
        asked.saves.program.ended = true;
        const third = await project.reopened("all");
        expect([third.prompts.askedChoices.length, await names(third)]).toEqual([1, ["Second"]]);
        await third.workspace.scenes.saveAll();
        await project.ended(third);
        expect(await names(await project.reopened("all"))).toEqual(["First"]);
    });

    test("another project's changes are not offered", async () => {
        const project = await new Project().written(), before = await project.opened(), {saveData} = await project.saves.opened();
        await rename(before, "Level", "Changed");
        await project.ended(before);
        expect(await (await KeptChangeRecords.of(saveData, "Another")).leftByEndedEditors()).toEqual([]);
        expect((await (await KeptChangeRecords.of(saveData, PROJECT.name)).leftByEndedEditors()).length).toBe(1);
    });

    test("leaving without saving forgets them", async () => {
        const project = await new Project().written(), before = await project.opened();
        await rename(before, "Level", "Changed");
        await project.kept(before);
        await before.keeping.discard();
        await before.saves.saveData.flush();
        expect(project.recordCount).toBe(0);
    });

    test("during play the scene from before it stays kept", async () => {
        const project = await new Project().written(), page = await project.opened();
        await rename(page, "Level", "Changed");
        await page.workspace.keepShownScene();
        const {mode} = await ask(page.harnessed, {op: "setMode", mode: "play"}), {entities} = await ask(page.harnessed, {op: "listEntities"});
        await ask(page.harnessed, {op: "renameEntity", entity: byName(entities, "Changed")!.entity, name: "Played"});
        page.workspace.mode = "edit";
        await page.keeping.check();
        page.workspace.mode = mode;
        project.nowMs += KEEP_INTERVAL_MS;
        await project.ended(page);
        expect(await names(await project.reopened("all"))).toEqual(["Changed"]);
    });
});
