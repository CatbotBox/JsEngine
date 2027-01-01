import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {dataAssetText} from "./dataAssetDrafts";
import {DataAssetsPanel} from "./dataAssetsPanel";
import {dataAssetDetailsOf, dataAssetGroupsOf, dataAssetsToolbarOf, DATA_ASSET_DIRTY_MARKER} from "./dataAssetsPanelView";
import {editorSessionOf} from "./editorSession";
import {EditorWorkspace} from "./editorWorkspace";
import {memoryWorkspaceServices} from "./editorWorkspaceTestHarness";
import type {RecordingEditorPrompts} from "./editorWorkspaceTestHarness";
import {FakeSettingsWorld} from "./fakeSettingsWorld";
import {FILE_CONFLICT_TITLE} from "./fileConflicts";
import {MemoryProjectTree} from "./memoryProjectTree";
import type {ResourceFieldReferences} from "./resourceFieldRename";

const PROJECT = {name: "Data asset fixture", startScene: null};
const NO_EVENTS = {onEvent: () => () => undefined};
const TUNING = "Tuning";
const TUNING_PATH = "assets/tuning.asset.json";
const STRAY_PATH = "assets/stray.asset.json";
const SPEED = "speed";
const NOT_EDITING = false;
const SHOWN = true;

const NO_REFERENCES: ResourceFieldReferences = {renameField: () => Promise.resolve()};

const panels: DataAssetsPanel[] = [];
const workspaces: EditorWorkspace[] = [];

afterEach(() => {
    for (const panel of panels.splice(0)) panel.dispose();
    for (const workspace of workspaces.splice(0)) workspace.stop();
});

class HeldReadsTree extends MemoryProjectTree {
    public holding = false;
    public readonly heldReads: (() => void)[] = [];

    public override read(path: string): Promise<Uint8Array> {
        const contents = super.read(path);
        if (!this.holding) return contents;
        return new Promise(resolve => this.heldReads.push(() => resolve(contents)));
    }

    public override async readText(path: string): Promise<string> {
        return new TextDecoder().decode(await super.read(path));
    }
}

async function opened() {
    const world = new FakeSettingsWorld();
    world.resourceSchemas.push({typeName: TUNING, fields: [{key: SPEED, kind: "number", nullable: false}]});
    world.defaults.set(TUNING, {[SPEED]: 1});
    const files = new HeldReadsTree();
    await files.write(TUNING_PATH, dataAssetText({type: TUNING}, {[SPEED]: 2}));
    await files.write(STRAY_PATH, "not json");
    const workspace = new EditorWorkspace(editorSessionOf({client: world.client, events: NO_EVENTS}, {files, project: PROJECT}), memoryWorkspaceServices());
    workspaces.push(workspace);
    await workspace.loadSchemas();
    const panel = new DataAssetsPanel(workspace, {editing: () => NOT_EDITING, references: NO_REFERENCES});
    panels.push(panel);
    panel.setVisible(SHOWN);
    await panel.whenSettled();
    await panel.open(TUNING_PATH);
    return {files, workspace, panel};
}

describe("the data assets panel", () => {
    test("an edited field marks the draft dirty until Save writes it to the file; Revert reloads the file", async () => {
        const {files, panel} = await opened();
        let dirtyChanges = 0;
        panel.onDirtyChanged(() => dirtyChanges++);
        expect(panel.editField(TUNING_PATH, SPEED, 5)).toBe(true);
        expect([panel.dirty, dataAssetsToolbarOf(panel).note, dataAssetGroupsOf(panel)[0].items[0].name]).toEqual([true, TUNING_PATH + DATA_ASSET_DIRTY_MARKER, "tuning.asset.json" + DATA_ASSET_DIRTY_MARKER]);
        await panel.save();
        expect(JSON.parse(files.text(TUNING_PATH)!).fields).toEqual({[SPEED]: 5});
        expect([panel.dirty, dirtyChanges]).toEqual([false, 2]);
        panel.editField(TUNING_PATH, SPEED, 7);
        await panel.revert();
        expect(panel.openDrafts.get(TUNING_PATH)?.fields).toEqual({[SPEED]: 5});
    });

    test("Save All writes every asset with unsaved fields, not only the shown one", async () => {
        const {files, panel} = await opened(), other = "assets/other.asset.json";
        await files.write(other, dataAssetText({type: TUNING}, {[SPEED]: 2}));
        panel.editField(TUNING_PATH, SPEED, 5);
        await panel.open(other);
        expect(panel.unsavedPaths).toEqual([TUNING_PATH]);
        panel.editField(other, SPEED, 6);
        await panel.saveAll();
        expect([TUNING_PATH, other].map(path => JSON.parse(files.text(path)!).fields)).toEqual([{[SPEED]: 5}, {[SPEED]: 6}]);
        expect([panel.dirty, panel.selectedPath, panel.unsavedPaths]).toEqual([false, other, []]);
    });

    test("a change on disk reloads a clean draft and warns about a dirty one", async () => {
        const {files, panel} = await opened();
        await files.write(TUNING_PATH, dataAssetText({type: TUNING}, {[SPEED]: 3}));
        files.announce([TUNING_PATH]);
        await panel.whenSettled();
        expect(panel.openDrafts.get(TUNING_PATH)?.fields).toEqual({[SPEED]: 3});
        panel.editField(TUNING_PATH, SPEED, 4);
        await files.write(TUNING_PATH, dataAssetText({type: TUNING}, {[SPEED]: 9}));
        files.announce([TUNING_PATH]);
        await panel.whenSettled();
        const details = dataAssetDetailsOf(panel);
        expect(details.kind === "fields" ? details.warnings.length : 0).toBe(1);
        expect(dataAssetsToolbarOf(panel)).toEqual({saveEnabled: true, revertEnabled: true, note: TUNING_PATH + DATA_ASSET_DIRTY_MARKER});
    });

    test("a clean draft stays open while a change on disk reloads it, and an edit made meanwhile is kept and warned about", async () => {
        const {files, panel} = await opened();
        files.holding = true;
        await files.write(TUNING_PATH, dataAssetText({type: TUNING}, {[SPEED]: 3}));
        files.announce([TUNING_PATH]);
        expect(panel.openDrafts.get(TUNING_PATH)?.fields).toEqual({[SPEED]: 2});
        expect(panel.editField(TUNING_PATH, SPEED, 4)).toBe(true);
        for (const release of files.heldReads.splice(0)) release();
        await panel.whenSettled();
        expect([panel.openDrafts.get(TUNING_PATH)?.fields, panel.isChangedOnDisk(TUNING_PATH)]).toEqual([{[SPEED]: 4}, true]);
    });

    test("two quick changes on disk leave the draft at the newer file even when the older read finishes last", async () => {
        const {files, panel} = await opened();
        files.holding = true;
        await files.write(TUNING_PATH, dataAssetText({type: TUNING}, {[SPEED]: 3}));
        files.announce([TUNING_PATH]);
        await files.write(TUNING_PATH, dataAssetText({type: TUNING}, {[SPEED]: 9}));
        files.announce([TUNING_PATH]);
        for (const release of files.heldReads.splice(0).reverse()) release();
        await panel.whenSettled();
        expect([panel.openDrafts.get(TUNING_PATH)?.fields, panel.dirty]).toEqual([{[SPEED]: 9}, false]);
    });

    test("saving over a file someone else saved asks first: Cancel keeps the draft, Reload theirs takes the file, Overwrite writes the draft", async () => {
        const {files, workspace, panel} = await opened();
        const prompts = workspace.prompts as RecordingEditorPrompts;
        const theirs = dataAssetText({type: TUNING}, {[SPEED]: 9});
        await files.write(TUNING_PATH, theirs);
        panel.editField(TUNING_PATH, SPEED, 4);

        prompts.choiceAnswer = undefined;
        await panel.save();
        expect([files.text(TUNING_PATH), panel.dirty, prompts.askedTitles]).toEqual([theirs, true, [FILE_CONFLICT_TITLE]]);

        prompts.choiceAnswer = "reload";
        await panel.save();
        expect([files.text(TUNING_PATH), panel.dirty, panel.openDrafts.get(TUNING_PATH)?.fields]).toEqual([theirs, false, {[SPEED]: 9}]);

        await files.write(TUNING_PATH, dataAssetText({type: TUNING}, {[SPEED]: 11}));
        panel.editField(TUNING_PATH, SPEED, 5);
        prompts.choiceAnswer = "overwrite";
        await panel.save();
        expect([JSON.parse(files.text(TUNING_PATH)!).fields, panel.dirty]).toEqual([{[SPEED]: 5}, false]);
        expect(prompts.askedTitles.length).toBe(3);
    });

    test("unsaved fields kept for a reload come back as unsaved, and saving them asks when the file changed in between", async () => {
        const before = await opened();
        expect(before.panel.changesToKeep()).toEqual([]);
        before.panel.editField(TUNING_PATH, SPEED, 5);
        const [kept] = before.panel.changesToKeep(), after = await opened();
        await after.panel.restoreChanges({...kept, baseVersion: after.workspace.fileVersions.of(TUNING_PATH)});
        expect([after.panel.dirty, after.panel.openDrafts.get(TUNING_PATH)?.fields]).toEqual([true, {[SPEED]: 5}]);
        await after.panel.save();
        expect([JSON.parse(after.files.text(TUNING_PATH)!).fields, after.panel.dirty]).toEqual([{[SPEED]: 5}, false]);

        const changed = await opened(), prompts = changed.workspace.prompts as RecordingEditorPrompts;
        const baseVersion = changed.workspace.fileVersions.of(TUNING_PATH), theirs = dataAssetText({type: TUNING}, {[SPEED]: 9});
        await changed.files.write(TUNING_PATH, theirs);
        await changed.panel.restoreChanges({...kept, baseVersion});
        await changed.panel.save();
        expect([changed.panel.openDrafts.get(TUNING_PATH)?.fields, prompts.askedTitles, changed.files.text(TUNING_PATH)]).toEqual([{[SPEED]: 5}, [FILE_CONFLICT_TITLE], theirs]);
    });

    test("opening a data asset from the workspace selects it", async () => {
        const {workspace, panel} = await opened();
        workspace.openDataAsset(STRAY_PATH);
        await panel.whenSettled();
        expect(panel.selectedPath).toBe(STRAY_PATH);
        expect(dataAssetDetailsOf(panel).kind).toBe("message");
    });
});
