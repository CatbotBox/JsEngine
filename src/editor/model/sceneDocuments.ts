import type {Entity} from "../../engine/core";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {NO_SCENE_ID} from "../../engine/scene/sceneInstance";
import {parseSceneDocument, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION, sceneDocumentText} from "../../engine/scene/sceneDocument";
import type {EditorResultOf, EditorSceneRef, ImportSnapshotRequest, ListEntitiesResult, LoadSceneRequest, SaveSceneResult, UnlistedResources} from "../editorProtocol";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import {projectFileVersionOf} from "../project/projectFileVersions";
import type {ProjectFileConflictError, ProjectFileVersion} from "../project/projectFileVersions";
import {sceneLoadStatus, sceneSaveStatus} from "./sceneStatusText";
import {EditorClientClosedError} from "./editorClient";
import type {EditorSession, EntityRemap} from "./editorSession";
import type {EditorWorkspace, EditorWorkspaceServices, WorkspaceStatus} from "./editorWorkspace";
import {askForFileConflictChoice, conflictOf, versionToOverwrite, writeExpectingVersion} from "./fileConflicts";
import type {KeptScene, KeptSceneChanges, KeptSceneTab} from "./keptChanges";
import {readVersionedText} from "./loadedFileVersions";
import type {LoadedFileVersions, VersionedText} from "./loadedFileVersions";
import {documentRootCount} from "./prefabInstancePaths";
import {
    allProjectPaths,
    fileNameProblem,
    isAncestorFolder,
    joinProjectPath,
    normalizeProjectPath,
    parentFolderOf,
    PREFAB_EXTENSION,
    projectFileKind,
    projectFolderPaths,
    ROOT_FOLDER_PATH,
    SCENE_EXTENSION,
    SCENES_FOLDER,
    stemOf,
} from "./projectFiles";
import {manifestStartScene, manifestWithStartScene} from "./projectManifestEdits";
import {RECENT_SCENES_STORAGE_KEY, recentScenesOf, recentScenesProjectKey, withoutRecentScene, withoutRecentScenes, withRecentScene} from "./recentScenes";
import {NO_WORLD_SCENES, sameWorldScenes} from "./sceneHierarchy";
import type {WorldScenes} from "./sceneHierarchy";
import {selectionAfterReload} from "./sceneReloadSelection";
import {sceneContentOf} from "./sceneContent";
import type {SceneContent} from "./sceneContent";
import {markUnchanged, renamedUnder, sceneEntryName, sceneRefOf, SceneTabs} from "./sceneTabs";
import type {SceneEntry, SceneTab, StashedScene, TabStash} from "./sceneTabs";
import {entityRemapOf, recordIdsOfRecords} from "./snapshotEntityPairing";
import type {EntityRefs, UndoCommand, UndoStack} from "./undoStack";

export interface TabHistory {
    readonly undo: UndoStack;
    readonly refs: EntityRefs;
}

export type EditorSceneTab = SceneTab<TabHistory>;

export interface ShownScenes {
    readonly tab: EditorSceneTab;
    readonly saved: KeptSceneTab;
    readonly selection: readonly Entity[];
}

export type RestartPoint = "latest" | "older";

interface BroughtBack {
    readonly remap: EntityRemap;
    readonly steppedBack: readonly UndoCommand[];
}

interface HeldTab {
    readonly tab: EditorSceneTab;
    readonly session: EditorSession;
}

interface EditsRead {
    readonly held: HeldTab;
    readonly changes: number;
}

type SaveChoice = "save" | "discard";

const SaveNotice = {
    MayCome: "mayCome",
    NoneComes: "noneComes",
} as const;

type SaveNotice = typeof SaveNotice[keyof typeof SaveNotice];

interface ConflictedSave {
    readonly conflict: ProjectFileConflictError;
    readonly result: SaveSceneResult;
}

export const LAST_LOADED_SCENE_REASON = "A tab keeps at least one loaded scene; open another scene first";
export const PREFAB_TAB_SCENES_REASON = "A prefab tab holds only its prefab";

const EDITOR_KEEPS_UNSAVED = "your unsaved changes are kept, and saving asks whether to overwrite it";
const GUEST_KEEPS_UNSAVED = "you still see the unsaved changes of the editors";
const PREFABS_FOLDER = "prefabs";
const DEFAULT_SCENE_STEM = "New Scene";
const EMPTY_SCENE_TEXT = sceneDocumentText({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: []});
const RESET_UNLISTED_RESOURCES: UnlistedResources = "reset";
const SAVE_CHOICES = [{label: "Save", value: "save" as const, primary: true}, {label: "Don't save", value: "discard" as const}];
const SAVED = "saved";
const NO_COST_MS = 0;
const ONE_MEMBER = 1;
const NOTHING_STEPPED_BACK: readonly UndoCommand[] = [];
const UNFINISHED_EDIT_TEXT = "The edit it was applying when it stopped is lost; make it again";

interface RestartedScene {
    readonly steppedBack: readonly UndoCommand[];
    readonly latestEditOrNone: string | undefined;
    readonly editUnfinished: boolean;
}

function startedAgainText({steppedBack, latestEditOrNone}: RestartedScene): string {
    if (steppedBack.length === 0) return `The game was started again with your scene as it was${latestEditOrNone === undefined ? "" : `; the last edit was "${latestEditOrNone}"`}`;
    const labels = steppedBack.map(command => `"${command.label}"`).join(", ");
    return `The game was started again with your scene as it was before ${labels}; Redo applies ${steppedBack.length === 1 ? "it" : "them"} again`;
}

function restartNotice(restarted: RestartedScene): WorkspaceStatus {
    const text = startedAgainText(restarted);
    if (restarted.editUnfinished) return {level: "warn", text: `${text}. ${UNFINISHED_EDIT_TEXT}`};
    return {level: restarted.steppedBack.length === 0 ? "info" : "warn", text};
}

export class SceneDocuments {
    public readonly tabs: SceneTabs<TabHistory>;
    public worldScenes: WorldScenes = NO_WORLD_SCENES;
    private start: string | null;
    private held: HeldTab | undefined;
    private versionsSeen = 0;
    private unfinishedEdit = false;
    private readonly warnedVersions = new Map<string, ProjectFileVersion>();
    private readonly edits = new WeakMap<SceneEntry, KeptSceneChanges>();
    private readonly activeScenes = new WeakMap<EditorSceneTab, SceneEntry | undefined>();
    private editsRead: EditsRead | undefined;

    public constructor(private readonly workspace: EditorWorkspace, private readonly services: EditorWorkspaceServices, startScene: string | null, createHistory: () => TabHistory) {
        this.tabs = new SceneTabs(createHistory);
        this.nowHolds(this.tabs.active);
        this.start = startScene === null ? null : normalizeProjectPath(startScene);
    }

    public get activeTab(): EditorSceneTab {
        return this.tabs.active;
    }

    public get startScene(): string | null {
        return this.start;
    }

    public get dirty(): boolean {
        return !this.workspace.readOnly && this.tabs.dirty;
    }

    public carriedInto(session: EditorSession): void {
        if (this.held !== undefined) this.held = {tab: this.held.tab, session};
    }

    public sessionAdopted(session: EditorSession): void {
        if (this.held?.session !== session) this.held = undefined;
    }

    public async bringBackShown(): Promise<void> {
        if (this.isInWorld(this.tabs.active)) return;
        const broughtBack = await this.workspace.run(async () => {
            await this.show(this.tabs.active);
            return true;
        });
        if (broughtBack === true) this.worldReplaced();
    }

    public get showsWorld(): boolean {
        return this.isInWorld(this.tabs.active);
    }

    public get versionsRemembered(): number {
        return this.versionsSeen;
    }

    public async stashShown(): Promise<number> {
        return this.showsWorld ? await this.stash(this.tabs.active) : NO_COST_MS;
    }

    public editUnfinished(): void {
        this.unfinishedEdit = true;
    }

    public shownScenes(): ShownScenes {
        const tab = this.tabs.active;
        return {tab, saved: this.savedScenesOf(tab, this.activeEntry()), selection: this.workspace.selection};
    }

    public async reopen({tab, saved, selection}: ShownScenes, point: RestartPoint): Promise<void> {
        const shared = this.isShared(tab), lost = this.workspace.readOnly || shared ? [] : tab.scenes.filter(entry => entry.dirty).map(entry => entry.path ?? sceneEntryName(entry));
        if (point === "older" && tab.olderStash !== undefined) {
            tab.stash = tab.olderStash;
            tab.olderStash = undefined;
        }
        const editUnfinished = this.unfinishedEdit;
        this.unfinishedEdit = false;
        const reopened = await this.workspace.run(async (): Promise<BroughtBack | "fromFiles" | undefined> => {
            if (tab !== this.tabs.active || this.isInWorld(tab)) return undefined;
            const stash = this.usableStashOf(tab);
            if (stash !== undefined) return await this.returnTo(tab, stash);
            await this.loadSaved(tab, saved);
            return "fromFiles";
        });
        if (reopened === undefined) return;
        if (reopened === "fromFiles") {
            this.worldReplaced();
            if (lost.length > 0) this.workspace.notice("warn", `The game was started again without the unsaved changes in ${lost.join(", ")}; saved files are unchanged`);
            return;
        }
        await this.workspace.run(() => this.reloadPending(tab));
        this.workspace.select(selection.map(entity => reopened.remap.get(entity)).filter((entity): entity is Entity => entity !== undefined));
        const {level, text} = restartNotice({steppedBack: reopened.steppedBack, latestEditOrNone: tab.history.undo.undoLabel, editUnfinished});
        this.workspace.notice(level, text);
        this.changed();
    }

    public activeEntry(): SceneEntry | undefined {
        const tab = this.tabs.active;
        return tab.entryOfScene(this.worldScenes.activeSceneId) ?? tab.loadedScenes()[0] ?? tab.main;
    }

    public sceneRefFor(sceneId: number): EditorSceneRef {
        const path = this.tabs.active.entryOfScene(sceneId)?.path ?? this.worldScenes.scenes.find(scene => scene.id === sceneId)?.path ?? null;
        return {id: sceneId, path};
    }

    public acceptListing(result: ListEntitiesResult): void {
        const tab = this.tabs.active;
        if (!sameWorldScenes(this.worldScenes, result)) this.worldScenes = {scenes: result.scenes, activeSceneId: result.activeSceneId};
        if (tab.markEdited(result.editedSceneIds, tab.history.undo.position)) this.changed();
    }

    public recentScenes(): string[] {
        return recentScenesOf(this.services.storage.read(RECENT_SCENES_STORAGE_KEY), this.projectKey());
    }

    public clearRecentScenes(): void {
        this.services.storage.write(RECENT_SCENES_STORAGE_KEY, withoutRecentScenes(this.services.storage.read(RECENT_SCENES_STORAGE_KEY), this.projectKey()));
    }

    public async openStartScene(): Promise<void> {
        if (this.start !== null) await this.openScene(this.start);
        const tab = this.tabs.active;
        const main = tab.main;
        if (main === undefined || main.sceneId !== null) return;
        await this.workspace.run(async () => {
            const result = await this.workspace.request({op: "setActiveScene", scene: sceneRefOf(main)});
            tab.bindScene(main, result.sceneId);
            await this.rememberUneditedContents(tab);
            this.changed();
        });
    }

    public async open(path: string): Promise<void> {
        if (projectFileKind(path) === "prefab") await this.openPrefab(path);
        else await this.openScene(path);
    }

    public async openRecent(path: string): Promise<void> {
        const normalized = normalizeProjectPath(path);
        const exists = await this.workspace.run(async () => allProjectPaths(await this.files().list()).has(normalized));
        if (exists === false) {
            this.services.storage.write(RECENT_SCENES_STORAGE_KEY, withoutRecentScene(this.services.storage.read(RECENT_SCENES_STORAGE_KEY), this.projectKey(), normalized));
            this.workspace.notice("warn", `${normalized} no longer exists, so it was taken off the recent scenes`);
            return;
        }
        if (exists === true) await this.openScene(normalized);
    }

    public async openScene(path: string): Promise<void> {
        await this.openDocument(normalizeProjectPath(path), "scene");
    }

    public async openPrefab(path: string): Promise<void> {
        await this.openDocument(normalizeProjectPath(path), "prefab");
    }

    public async newScene(): Promise<void> {
        if (!this.requireEditing("make a new scene")) return;
        const opened = await this.workspace.run(async () => {
            await this.replaceOrAddTab("scene", tab => this.loadEmpty(tab));
            return true;
        });
        if (opened !== true) return;
        this.worldReplaced();
        this.workspace.notice("info", "New scene");
    }

    public async activate(tab: EditorSceneTab): Promise<boolean> {
        if (tab === this.tabs.active) return true;
        if (!this.tabs.tabs.includes(tab) || !this.requireEditing("switch scene tabs")) return false;
        const switched = await this.workspace.run(async () => {
            const current = this.tabs.active;
            if (tab === current || !this.tabs.tabs.includes(tab)) return false;
            try {
                await this.show(tab);
            } catch (error) {
                await this.putBack(current);
                throw error;
            }
            this.tabs.activate(tab);
            await this.reloadPending(tab);
            return true;
        });
        if (switched === true) this.worldReplaced();
        return this.tabs.active === tab;
    }

    public async closeTab(tab: EditorSceneTab): Promise<void> {
        if (this.tabs.tabs.length === 1 || !this.tabs.tabs.includes(tab)) return;
        if (tab.dirty && !this.workspace.readOnly) {
            if (!(await this.activate(tab))) return;
            const choice = await this.askToSave(`${tab.name} has unsaved changes.`);
            if (choice === undefined || (choice === "save" && !(await this.saveTab(tab, false)))) return;
        }
        if (tab !== this.tabs.active) {
            this.tabs.remove(tab);
            this.changed();
            return;
        }
        const next = this.tabs.successorOf(tab);
        if (next === undefined || !this.requireEditing("close a scene tab")) return;
        const closed = await this.workspace.run(async () => {
            if (this.tabs.active !== tab || !this.tabs.tabs.includes(next)) return false;
            try {
                await this.show(next);
            } catch (error) {
                await this.putBack(tab);
                throw error;
            }
            this.tabs.remove(tab);
            this.tabs.activate(next);
            await this.reloadPending(next);
            return true;
        });
        if (closed === true) this.worldReplaced();
    }

    public async save(): Promise<boolean> {
        return this.saveTab(this.tabs.active, true);
    }

    public async saveAs(): Promise<boolean> {
        const entry = this.activeEntry();
        return entry !== undefined && this.saveEntryAs(entry);
    }

    public async saveAll(): Promise<boolean> {
        if (!this.requireEditing("save") || !this.requireWritable()) return false;
        const start = this.tabs.active;
        for (const tab of [...this.tabs.tabs]) {
            if (!tab.dirty) continue;
            if (!(await this.activate(tab)) || !(await this.saveTab(tab, false))) return false;
        }
        if (this.tabs.tabs.includes(start)) await this.activate(start);
        return true;
    }

    public async saveEntry(entry: SceneEntry): Promise<boolean> {
        if (!this.requireEditing("save a scene") || !this.requireWritable()) return false;
        const path = entry.path ?? await this.askSavePath(entry);
        return path !== undefined && this.writeEntry(entry, path);
    }

    public async saveEntryAs(entry: SceneEntry): Promise<boolean> {
        if (!this.requireEditing("save a scene") || !this.requireWritable()) return false;
        const path = await this.askSavePath(entry);
        return path !== undefined && this.writeEntry(entry, path);
    }

    public async setActiveScene(entry: SceneEntry): Promise<void> {
        const tab = this.tabs.active;
        if (!entry.loaded || !tab.scenes.includes(entry) || !this.requireEditing("change the active scene")) return;
        await this.workspace.run(async () => {
            const result = await this.workspace.request({op: "setActiveScene", scene: sceneRefOf(entry)});
            tab.bindScene(entry, result.sceneId);
            await this.rememberUneditedContents(tab);
            this.changed();
        });
    }

    public async unloadScene(entry: SceneEntry, removed: boolean): Promise<void> {
        const tab = this.tabs.active;
        if (!tab.scenes.includes(entry) || !this.requireEditing(removed ? "remove a scene" : "unload a scene")) return;
        const others = tab.loadedScenes().filter(other => other !== entry);
        if (entry.loaded && others.length === 0) {
            this.workspace.notice("warn", LAST_LOADED_SCENE_REASON);
            return;
        }
        if (entry.loaded && entry.dirty && !this.workspace.readOnly) {
            const choice = await this.askToSave(`${sceneEntryName(entry)} has unsaved changes.`);
            if (choice === undefined || (choice === "save" && !(await this.saveEntry(entry)))) return;
        }
        await this.workspace.run(async () => {
            if (entry.loaded && entry.sceneId !== null) {
                const unloaded = await this.workspace.request({op: "unloadScene", sceneId: entry.sceneId});
                const keepsActive = unloaded.activeSceneId !== NO_SCENE_ID && unloaded.activeSceneId !== entry.sceneId && tab.entryOfScene(unloaded.activeSceneId) !== undefined;
                if (!keepsActive) {
                    const next = others[0];
                    const activated = await this.workspace.request({op: "setActiveScene", scene: sceneRefOf(next)});
                    tab.bindScene(next, activated.sceneId);
                }
            }
            entry.sceneId = null;
            entry.loaded = false;
            markUnchanged(entry);
            if (removed || entry.path === null) tab.removeEntry(entry);
            await this.rememberUneditedContents(tab);
            this.changed();
        });
    }

    public async loadScene(entry: SceneEntry): Promise<void> {
        const path = entry.path;
        if (path === null || entry.loaded) return;
        await this.addScene(path, entry);
    }

    public async openSceneAdditive(path: string): Promise<void> {
        const normalized = normalizeProjectPath(path);
        const tab = this.tabs.active;
        const existing = tab.entryWithPath(normalized);
        if (existing?.loaded === true) {
            this.workspace.notice("info", `${normalized} is already open`);
            return;
        }
        const holding = this.tabs.tabHolding(normalized);
        if (holding !== undefined) {
            this.workspace.notice("warn", `${normalized} is open in the ${holding.name} tab; close it there first`);
            return;
        }
        await this.addScene(normalized, existing);
    }

    public async setStartScene(path: string): Promise<void> {
        if (!this.requireWritable()) return;
        const normalized = normalizeProjectPath(path);
        await this.workspace.run(async () => {
            await this.writeStartScene(normalized);
            this.workspace.notice("info", `${normalized} is now the start scene`);
        });
    }

    public async manifestChanged(): Promise<void> {
        try {
            const text = await this.files().readText(PROJECT_MANIFEST_FILE);
            const start = manifestStartScene(text);
            if (start === this.start) return;
            this.start = start;
            this.changed();
        } catch (error) {
            this.workspace.reportError(error);
        }
    }

    public pathRenamed(from: string, to: string): void {
        if (!this.tabs.renamePaths(from, to)) return;
        if (this.sharesProject) for (const tab of this.tabs.tabs) this.reopenRenamed(tab, to);
        this.changed();
    }

    private get sharesProject(): boolean {
        return (this.workspace.collaboration?.members.length ?? ONE_MEMBER) > ONE_MEMBER;
    }

    private reopenRenamed(tab: EditorSceneTab, renamed: string): void {
        for (const {path} of tab.loadedScenes()) {
            if (path === null || !isAncestorFolder(renamed, path)) continue;
            tab.pathsToReopen.add(path);
            tab.pendingReloadPaths.add(path);
        }
    }

    public pathDeleted(path: string): void {
        const forgotten = this.tabs.forgetDeletedPaths(path);
        if (forgotten.length > 0) {
            this.workspace.notice("warn", `${forgotten.join(", ")} ${forgotten.length === 1 ? "was" : "were"} deleted; open scenes from ${forgotten.length === 1 ? "it are" : "them are"} now ${sceneEntryName({path: null})}, save them to keep their entities`);
            this.changed();
        }
        if (this.start !== null && isAncestorFolder(path, this.start)) this.workspace.notice("warn", `The start scene ${this.start} was deleted; set another start scene`);
    }

    public async fileChangedOnDisk(path: string): Promise<void> {
        const normalized = normalizeProjectPath(path);
        const holding = this.tabs.tabHolding(normalized);
        if (holding === undefined) return;
        holding.pendingReloadPaths.add(normalized);
        await this.workspace.run(async () => {
            const tab = this.tabs.tabHolding(normalized);
            if (tab !== undefined) await this.reloadPending(tab);
        });
    }

    public async updatedOnDisk(paths: readonly string[]): Promise<void> {
        for (const path of paths) this.tabs.tabHolding(path)?.pendingReloadPaths.add(normalizeProjectPath(path));
        if (this.tabs.active.pendingReloadPaths.size === 0) return;
        await this.files().list();
        await this.reloadPending(this.tabs.active, SaveNotice.NoneComes);
    }

    public async savedWithEditsElsewhere(path: string): Promise<void> {
        const normalized = normalizeProjectPath(path);
        this.tabs.tabHolding(normalized)?.pathsSavedWithEdits.add(normalized);
        await this.fileChangedOnDisk(normalized);
    }

    public isSavedWithEdits(path: string): boolean {
        return this.tabs.tabHolding(path)?.pathsSavedWithEdits.has(path) ?? false;
    }

    public async reloadPendingFromDisk(): Promise<void> {
        if (this.tabs.active.pendingReloadPaths.size === 0) return;
        await this.workspace.run(() => this.reloadPending(this.tabs.active));
    }

    public markShownEdits(): Promise<void> {
        return this.showsWorld ? this.markEditedScenes(this.tabs.active) : Promise.resolve();
    }

    public async readEdits(): Promise<number> {
        const held = this.held, changes = this.workspace.changesSeen();
        if (held === undefined || !this.isInWorld(held.tab)) return NO_COST_MS;
        const {tab} = held, upToDate = this.editsRead?.held === held && this.editsRead.changes === changes;
        this.activeScenes.set(tab, tab === this.tabs.active ? this.activeEntry() : tab.main);
        let tookMs = NO_COST_MS;
        for (const entry of tab.scenes) {
            if (entry.dirty && !(upToDate && this.edits.has(entry))) tookMs += await this.readEditsOf(entry);
        }
        this.editsRead = {held, changes};
        return tookMs;
    }

    public async loadedTexts(): Promise<ReadonlyMap<string, string>> {
        const texts = new Map<string, string>();
        for (const entry of this.tabs.active.loadedScenes()) {
            if (entry.path !== null) texts.set(entry.path, (await this.workspace.request({op: "readScene", scene: sceneRefOf(entry)})).sceneText);
        }
        return texts;
    }

    public changesToKeep(): KeptSceneTab[] | undefined {
        const changed = this.tabs.tabs.filter(tab => tab.dirty);
        if (changed.some(tab => tab.scenes.some(entry => entry.dirty && !this.edits.has(entry)))) return undefined;
        return changed.map(tab => ({
            kind: tab.kind,
            shown: tab === this.tabs.active,
            scenes: tab.scenes.map(entry => ({path: entry.path, loaded: entry.loaded, active: entry === this.activeScenes.get(tab), changes: entry.dirty ? this.edits.get(entry) : undefined})),
        }));
    }

    public async restoreChanges(kept: readonly KeptSceneTab[]): Promise<KeptSceneTab[]> {
        const failed: KeptSceneTab[] = [];
        let shown: EditorSceneTab | undefined;
        for (const keptTab of kept) {
            if (!(await this.restoreTab(keptTab))) failed.push(keptTab);
            else if (keptTab.shown) shown = this.tabs.active;
        }
        if (shown !== undefined) await this.activate(shown);
        return failed;
    }

    private async readEditsOf(entry: SceneEntry): Promise<number> {
        const {sceneText, mode, tookMs} = await this.workspace.request({op: "readScene", scene: sceneRefOf(entry)});
        if (mode !== "edit") return tookMs;
        const savedContent = entry.savedContentOrUnknown, baseVersion = entry.path === null ? undefined : this.versions().of(entry.path);
        const known = this.edits.get(entry);
        if (known?.sceneText !== sceneText || known.savedContent !== savedContent || known.baseVersion !== baseVersion) this.edits.set(entry, {sceneText, savedContent, baseVersion});
        return tookMs;
    }

    private async restoreTab(kept: KeptSceneTab): Promise<boolean> {
        const holding = this.tabs.tabs.find(tab => kept.scenes.some(scene => scene.path !== null && tab.entryWithPath(scene.path)?.loaded === true));
        if (holding !== undefined && !(await this.activate(holding))) return false;
        const opened = await this.workspace.run(async () => {
            if (holding === undefined) {
                await this.replaceOrAddTab(kept.kind, tab => this.loadKept(tab, kept));
            } else {
                await this.loadKept(holding, kept);
                holding.history.undo.clear();
            }
            return true;
        });
        if (opened !== true) return false;
        this.worldReplaced();
        return true;
    }

    private savedScenesOf(tab: EditorSceneTab, activeOrNone: SceneEntry | undefined): KeptSceneTab {
        return {kind: tab.kind, shown: true, scenes: tab.scenes.map(entry => ({path: entry.path, loaded: entry.loaded, active: entry === activeOrNone}))};
    }

    private async loadSaved(tab: EditorSceneTab, saved: KeptSceneTab): Promise<void> {
        tab.history.undo.clear();
        await this.loadKept(tab, saved);
        if (tab.loadedScenes().length === 0) await this.loadEmpty(tab);
    }

    private async loadEmpty(tab: EditorSceneTab): Promise<void> {
        const loaded = await this.replacingWorld({op: "loadScene", sceneText: EMPTY_SCENE_TEXT});
        await this.showOnly(tab, this.tabs.entry(null, null), loaded.sceneId);
    }

    private async loadKept(tab: EditorSceneTab, kept: KeptSceneTab): Promise<void> {
        let active: SceneEntry | undefined;
        tab.scenes.splice(0);
        for (const scene of kept.scenes) {
            const entry = await this.loadKeptScene(tab, scene);
            if (scene.active) active = entry;
        }
        if (active !== undefined) tab.bindScene(active, (await this.workspace.request({op: "setActiveScene", scene: sceneRefOf(active)})).sceneId);
        this.nowHolds(tab);
        this.dropStashes(tab);
        await this.rememberUneditedContents(tab);
        const changedPaths = kept.scenes.flatMap(({path, changes}) => path === null || changes === undefined ? [] : [path]);
        await this.workspace.collaboration?.shareUnsavedScenes(changedPaths);
    }

    private async loadKeptScene(tab: EditorSceneTab, {path: keptPath, loaded, changes}: KeptScene): Promise<SceneEntry | undefined> {
        const onDisk = keptPath === null ? undefined : await readVersionedText(this.files(), keptPath).catch(() => undefined);
        const path = onDisk === undefined ? null : keptPath, sceneText = changes?.sceneText ?? onDisk?.text;
        if (sceneText === undefined) return undefined;
        const entry = this.tabs.entry(path, null, loaded);
        if (loaded) {
            const additive = tab.loadedScenes().length > 0;
            if (additive) await this.keepActiveSceneBound(tab);
            const load: LoadSceneRequest = {op: "loadScene", sceneText, ...(path === null ? {} : {path}), ...(additive ? {additive} : {})};
            const {sceneId} = await (additive ? this.workspace.request(load) : this.replacingWorld(load));
            tab.scenes.push(entry);
            tab.bindScene(entry, sceneId);
        } else {
            tab.scenes.push(entry);
        }
        if (path !== null && onDisk !== undefined) this.loadedFromDisk(path, changes?.baseVersion ?? onDisk.version);
        if (changes === undefined) return entry;
        entry.dirty = true;
        if (onDisk?.version === changes.baseVersion) entry.savedContentOrUnknown = changes.savedContent;
        else if (path !== null && onDisk !== undefined) this.warnChangedUnderEdits(path, onDisk.version);
        return entry;
    }

    private async openDocument(path: string, kind: "scene" | "prefab"): Promise<void> {
        const holding = this.tabs.tabHolding(path);
        if (holding !== undefined) {
            await this.activate(holding);
            return;
        }
        if (!this.requireEditing(kind === "prefab" ? "open a prefab" : "open a scene")) return;
        const opened = await this.workspace.run(async () => {
            if (this.tabs.tabHolding(path) !== undefined) return false;
            const onDisk = await readVersionedText(this.files(), path);
            await this.replaceOrAddTab(kind, async tab => {
                const loaded = await this.replacingWorld({op: "loadScene", sceneText: onDisk.text, path});
                await this.showOnly(tab, this.tabs.entry(path, null), loaded.sceneId);
                this.workspace.notice("info", `${sceneLoadStatus(loaded)} from ${path}`);
            });
            this.loadedFromDisk(path, onDisk.version);
            if (kind === "scene") this.rememberRecent(path);
            return true;
        });
        if (opened === true) this.worldReplaced();
        const raced = opened === false ? this.tabs.tabHolding(path) : undefined;
        if (raced !== undefined) await this.activate(raced);
    }

    private async replaceOrAddTab(kind: "scene" | "prefab", load: (tab: EditorSceneTab) => Promise<void>): Promise<void> {
        const current = this.tabs.active;
        if (kind === "scene" && current.replaceable) {
            try {
                await load(current);
            } catch (error) {
                await this.putBack(current);
                throw error;
            }
            current.history.undo.clear();
            return;
        }
        await this.stashHeld();
        const tab = this.tabs.add(kind, kind === "prefab" ? current.key : undefined);
        try {
            await load(tab);
        } catch (error) {
            this.tabs.remove(tab);
            await this.putBack(current);
            throw error;
        }
        this.tabs.activate(tab);
    }

    private async showOnly(tab: EditorSceneTab, entry: SceneEntry, sceneId: number): Promise<void> {
        tab.scenes.splice(0, tab.scenes.length, entry);
        tab.bindScene(entry, sceneId);
        this.nowHolds(tab);
        this.dropStashes(tab);
        this.worldScenes = {scenes: [sceneRefOf(entry)], activeSceneId: sceneId};
        entry.savedContentOrUnknown = await this.contentInWorld(tab, entry);
    }

    private async refreshWorldScenes(): Promise<void> {
        const listed = await this.workspace.request({op: "listEntities"});
        this.worldScenes = {scenes: listed.scenes, activeSceneId: listed.activeSceneId};
    }

    private async contentInWorld(tab: EditorSceneTab, entry: SceneEntry): Promise<SceneContent> {
        const result = await this.sceneInWorld(tab, entry);
        tab.bindScene(entry, result.sceneId);
        return sceneContentOf(result.sceneText);
    }

    private async sceneInWorld(tab: EditorSceneTab, entry: SceneEntry, pathOrNone: string | null = entry.path): Promise<SaveSceneResult> {
        if (!this.isInWorld(tab)) throw new Error(`${pathOrNone ?? sceneEntryName(entry)} was not saved: the game was started again and does not hold this scene`);
        return this.workspace.request({op: "saveScene", scene: {id: entry.sceneId ?? NO_SCENE_ID, path: pathOrNone}});
    }

    private isInWorld(tab: EditorSceneTab): boolean {
        return this.held?.tab === tab && this.held.session === this.workspace.session;
    }

    private nowHolds(tab: EditorSceneTab): void {
        this.held = {tab, session: this.workspace.session};
    }

    private async replacingWorld<R extends LoadSceneRequest | ImportSnapshotRequest>(request: R): Promise<EditorResultOf<R>> {
        const before = this.held;
        this.held = undefined;
        try {
            return await this.workspace.request(request);
        } catch (error) {
            if (error instanceof EditorClientClosedError) this.held ??= before;
            throw error;
        }
    }

    private async markEditedScenes(tab: EditorSceneTab): Promise<void> {
        const listed = await this.workspace.request({op: "listEntities"});
        this.worldScenes = {scenes: listed.scenes, activeSceneId: listed.activeSceneId};
        if (tab.markEdited(listed.editedSceneIds, tab.history.undo.position)) this.changed();
    }

    private async rememberUneditedContents(tab: EditorSceneTab): Promise<void> {
        await this.markEditedScenes(tab);
        for (const entry of tab.loadedScenes()) if (!entry.dirty) entry.savedContentOrUnknown = await this.contentInWorld(tab, entry);
    }

    public leavingHistoryPosition(): void {
        const tab = this.tabs.active;
        for (const entry of tab.unchangedScenes()) entry.savedAt.add(tab.history.undo.position);
    }

    public async historyMoved(): Promise<void> {
        const tab = this.tabs.active;
        const position = tab.history.undo.position;
        const candidates = tab.loadedScenes().filter(entry => entry.savedAt.has(position));
        if (candidates.length > 0) await this.unmarkScenesBackAtSaved(tab, candidates);
        else if (tab.unchangedScenes().length > 0) await this.markEditedScenes(tab);
    }

    private async unmarkScenesBackAtSaved(tab: EditorSceneTab, candidates: readonly SceneEntry[]): Promise<void> {
        await this.markEditedScenes(tab);
        let unmarked = false;
        for (const entry of candidates) {
            if (!entry.dirty || entry.savedContentOrUnknown === undefined) continue;
            if (await this.contentInWorld(tab, entry) !== entry.savedContentOrUnknown) continue;
            markUnchanged(entry);
            unmarked = true;
        }
        if (unmarked) this.changed();
    }

    private async addScene(path: string, existing: SceneEntry | undefined): Promise<void> {
        const tab = this.tabs.active;
        if (tab.kind === "prefab") {
            this.workspace.notice("warn", PREFAB_TAB_SCENES_REASON);
            return;
        }
        if (!this.requireEditing("add a scene")) return;
        await this.workspace.run(async () => {
            const onDisk = await readVersionedText(this.files(), path);
            await this.keepActiveSceneBound(tab);
            const loaded = await this.workspace.request({op: "loadScene", sceneText: onDisk.text, path, additive: true});
            const entry = existing ?? this.tabs.entry(path, null);
            if (!tab.scenes.includes(entry)) tab.scenes.push(entry);
            tab.bindScene(entry, loaded.sceneId);
            entry.loaded = true;
            markUnchanged(entry);
            this.loadedFromDisk(path, onDisk.version);
            await this.rememberUneditedContents(tab);
            this.rememberRecent(path);
            this.workspace.notice("info", `${sceneLoadStatus(loaded)} from ${path}`);
            this.changed();
        });
    }

    private async keepActiveSceneBound(tab: EditorSceneTab): Promise<void> {
        await this.refreshWorldScenes();
        const activeId = this.worldScenes.activeSceneId;
        if (activeId !== NO_SCENE_ID && tab.entryOfScene(activeId) !== undefined) return;
        const first = tab.loadedScenes()[0];
        if (first === undefined) return;
        const result = await this.workspace.request({op: "setActiveScene", scene: sceneRefOf(first)});
        tab.bindScene(first, result.sceneId);
        this.worldScenes = {...this.worldScenes, activeSceneId: result.sceneId};
    }

    private async show(tab: EditorSceneTab): Promise<void> {
        if (this.held?.tab === tab) return;
        await this.stashHeld();
        await this.restore(tab);
    }

    private async putBack(tab: EditorSceneTab): Promise<void> {
        await this.show(tab).catch(error => this.workspace.reportError(error));
    }

    private async stashHeld(): Promise<void> {
        const tab = this.held?.tab;
        if (tab === undefined || !this.isInWorld(tab)) return;
        await this.workspace.collaboration?.settle();
        await this.markEditedScenes(tab);
        await this.stash(tab);
        await this.readEdits();
    }

    private async stash(tab: EditorSceneTab): Promise<number> {
        const exporting = this.workspace.request({op: "exportSnapshot"});
        const {undo, refs} = tab.history;
        const state = {scenes: tab.scenes.map(entry => this.stashedScene(entry)), history: undo.mark(), refs: refs.mark(), sharedPositionOrNone: this.workspace.collaboration?.position};
        const {documentText, entities, records, nextRecordIds, mode, tookMs} = await exporting;
        if (mode !== "edit") return tookMs;
        tab.olderStash = tab.stash;
        tab.stash = {documentText, entities, records, nextRecordIds, ...state};
        return tookMs;
    }

    private stashedScene(entry: SceneEntry): StashedScene {
        const {sceneId, loaded, dirty, savedContentOrUnknown, savedAt, path} = entry;
        return {entry, sceneId, loaded, dirty, savedContentOrUnknown, savedAt: [...savedAt], versionOrNone: path === null ? undefined : this.versions().of(path)};
    }

    private dropStashes(tab: EditorSceneTab): void {
        tab.stash = undefined;
        tab.olderStash = undefined;
    }

    private isShared(tab: EditorSceneTab): boolean {
        return this.workspace.collaboration?.relaying === true && tab.main?.path !== null;
    }

    private versionsChangedSince(stash: TabStash): string[] {
        return stash.scenes.flatMap(({entry: {path}, loaded, versionOrNone}) => path !== null && loaded && this.versions().of(path) !== versionOrNone ? [path] : []);
    }

    private usableStashOf(tab: EditorSceneTab): TabStash | undefined {
        const stash = tab.stash;
        if (stash === undefined || !this.isShared(tab)) return stash;
        const position = stash.sharedPositionOrNone;
        const reachable = position !== undefined && this.workspace.collaboration?.canReturnTo(position) === true;
        return reachable && this.versionsChangedSince(stash).length === 0 ? stash : undefined;
    }

    private async restore(tab: EditorSceneTab): Promise<void> {
        const shown = tab === this.tabs.active, stash = shown ? this.usableStashOf(tab) : tab.stash;
        if (stash === undefined) {
            await this.loadSaved(tab, this.savedScenesOf(tab, tab.main));
            return;
        }
        if (shown) {
            await this.returnTo(tab, stash);
            return;
        }
        await this.importStash(tab, stash);
        await this.workspace.collaboration?.documentsRestored();
        await this.rememberUneditedContents(tab);
    }

    private async returnTo(tab: EditorSceneTab, stash: TabStash): Promise<BroughtBack> {
        const collaboration = this.workspace.collaboration, shared = this.isShared(tab);
        const steppedBack = shared ? NOTHING_STEPPED_BACK : tab.history.undo.returnTo(stash.history);
        tab.history.refs.returnTo(stash.refs);
        this.returnScenes(tab, stash);
        const remap = await this.importStash(tab, stash);
        if (shared && stash.sharedPositionOrNone !== undefined) {
            await collaboration?.returnedTo(stash.sharedPositionOrNone, tab.loadedScenes().flatMap(({path}) => path === null ? [] : [path]));
        }
        await collaboration?.documentsRestored();
        await this.markChangedScenes(tab);
        return {remap, steppedBack};
    }

    private returnScenes(tab: EditorSceneTab, stash: TabStash): void {
        for (const path of this.versionsChangedSince(stash)) tab.pendingReloadPaths.add(normalizeProjectPath(path));
        tab.scenes.splice(0, tab.scenes.length, ...stash.scenes.map(({entry}) => entry));
        for (const {entry, sceneId, loaded, dirty, savedContentOrUnknown, savedAt, versionOrNone} of stash.scenes) {
            entry.sceneId = sceneId;
            entry.loaded = loaded;
            entry.dirty = dirty;
            entry.savedContentOrUnknown = savedContentOrUnknown;
            entry.savedAt.clear();
            for (const position of savedAt) entry.savedAt.add(position);
            if (entry.path !== null && versionOrNone !== undefined) this.versions().remember(entry.path, versionOrNone);
        }
    }

    private async markChangedScenes(tab: EditorSceneTab): Promise<void> {
        for (const entry of tab.unchangedScenes()) {
            const saved = entry.savedContentOrUnknown, content = await this.contentInWorld(tab, entry);
            if (saved === undefined || saved === content) entry.savedContentOrUnknown = content;
            else entry.dirty = true;
        }
        this.changed();
    }

    private async importStash(tab: EditorSceneTab, stash: TabStash): Promise<EntityRemap> {
        const imported = await this.replacingWorld({
            op: "importSnapshot",
            documentText: stash.documentText,
            mode: "edit",
            unlistedResources: RESET_UNLISTED_RESOURCES,
            recordIds: recordIdsOfRecords(stash.records),
            nextRecordIds: stash.nextRecordIds,
        });
        const remap = entityRemapOf(stash, imported), {refs} = tab.history;
        refs.remap(remap);
        if (tab.stash === stash) tab.stash = {...stash, entities: imported.entities, records: imported.records, refs: refs.mark()};
        this.nowHolds(tab);
        await this.refreshWorldScenes();
        return remap;
    }

    private async saveTab(tab: EditorSceneTab, includeActive: boolean): Promise<boolean> {
        if (tab !== this.tabs.active || !this.requireEditing("save a scene")) return false;
        const active = this.activeEntry();
        const targets = tab.loadedScenes().filter(entry => entry.dirty || (includeActive && (entry === active || entry.path === null)));
        for (const entry of targets) if (!(await this.saveEntry(entry))) return false;
        return true;
    }

    private async writeEntry(entry: SceneEntry, path: string): Promise<boolean> {
        const tab = this.tabs.active;
        if (!tab.scenes.includes(entry)) return false;
        const expectedVersion = path === entry.path ? this.versions().of(path) : undefined;
        const attempt = await this.workspace.run(async (): Promise<ConflictedSave | typeof SAVED> => {
            const result = await this.serializedForSave(tab, entry, path);
            try {
                await writeExpectingVersion(this.files(), this.versions(), path, result.sceneText, expectedVersion);
            } catch (error) {
                const conflict = conflictOf(error);
                if (conflict === undefined) throw error;
                return {conflict, result};
            }
            await this.finishSave(tab, entry, path, result);
            return SAVED;
        });
        if (attempt === undefined) return false;
        return attempt === SAVED || await this.resolveSaveConflict(tab, entry, path, attempt);
    }

    private async serializedForSave(tab: EditorSceneTab, entry: SceneEntry, path: string): Promise<SaveSceneResult> {
        await this.workspace.collaboration?.settle();
        const result = await this.sceneInWorld(tab, entry, path);
        if (tab.kind === "prefab" && documentRootCount(parseSceneDocument(result.sceneText)) !== 1) {
            throw new Error(`${path} is a prefab, which must have exactly one root entity; parent the others under one root before saving`);
        }
        return result;
    }

    private async resolveSaveConflict(tab: EditorSceneTab, entry: SceneEntry, path: string, attempt: ConflictedSave): Promise<boolean> {
        const choice = await askForFileConflictChoice(this.services.prompts, attempt.conflict);
        if (choice === undefined) {
            this.workspace.notice("info", `${path} was not saved; your changes are still open`);
            return false;
        }
        const resolved = await this.workspace.run(async () => {
            if (this.tabs.active !== tab || !tab.scenes.includes(entry)) return false;
            if (choice === "reload") {
                await this.reloadEntry(tab, entry, path, await readVersionedText(this.files(), path));
                return false;
            }
            const current = this.workspace.collaboration === undefined ? attempt.result : await this.serializedForSave(tab, entry, path);
            await writeExpectingVersion(this.files(), this.versions(), path, current.sceneText, versionToOverwrite(attempt.conflict));
            await this.finishSave(tab, entry, path, current);
            return true;
        });
        return resolved === true;
    }

    private async finishSave(tab: EditorSceneTab, entry: SceneEntry, path: string, result: SaveSceneResult): Promise<void> {
        tab.bindScene(entry, result.sceneId);
        entry.path = path;
        markUnchanged(entry);
        entry.savedContentOrUnknown = await sceneContentOf(result.sceneText);
        this.versionsSeen++;
        this.workspace.keepShownSceneSoon();
        this.warnedVersions.delete(path);
        if (tab.kind !== "prefab") this.rememberRecent(path);
        this.workspace.collaboration?.sceneSaved(path);
        this.workspace.notice("info", sceneSaveStatus(result.report, path));
        this.changed();
    }

    public async savedElsewhere(path: string, version: ProjectFileVersion, contentMayMatch: boolean): Promise<void> {
        const tab = this.tabs.tabHolding(path);
        if (tab === undefined) return;
        this.rememberDiskVersion(path, version);
        const entry = tab.entryWithPath(path);
        if (entry === undefined || !entry.loaded) return;
        const comparable = contentMayMatch && tab === this.tabs.active && this.workspace.mode === "edit";
        if (comparable) await this.markEditedScenes(tab);
        if (!contentMayMatch || entry.dirty) entry.savedContentOrUnknown = undefined;
        if (!comparable || !entry.dirty) return;
        const result = await this.sceneInWorld(tab, entry, path);
        if (await projectFileVersionOf(result.sceneText) !== version) return;
        markUnchanged(entry);
        entry.savedContentOrUnknown = await sceneContentOf(result.sceneText);
        this.changed();
    }

    private async reloadPending(tab: EditorSceneTab, saveNotice: SaveNotice = SaveNotice.MayCome): Promise<void> {
        for (const path of [...tab.pendingReloadPaths]) {
            try {
                await this.reloadPendingPath(tab, path, saveNotice);
            } catch (error) {
                tab.pendingReloadPaths.delete(path);
                this.workspace.reportError(error);
            }
        }
    }

    private async reloadPendingPath(tab: EditorSceneTab, path: string, saveNotice: SaveNotice): Promise<void> {
        const entry = tab.entryWithPath(path), reopens = tab.pathsToReopen.has(path);
        const onDisk = entry?.loaded === true ? await readVersionedText(this.files(), path).catch(() => undefined) : undefined;
        const editingHere = tab === this.tabs.active && this.workspace.mode === "edit";
        if (saveNotice === SaveNotice.MayCome && editingHere && onDisk !== undefined && onDisk.version !== this.versions().of(path)) await this.workspace.collaboration?.awaitSaveNotice(path, onDisk.version);
        if (entry === undefined || onDisk === undefined || (!reopens && onDisk.version === this.versions().of(path))) {
            tab.pendingReloadPaths.delete(path);
            tab.pathsToReopen.delete(path);
            tab.pathsSavedWithEdits.delete(path);
            return;
        }
        if (editingHere) this.acceptListing(await this.workspace.request({op: "listEntities"}));
        if (entry.dirty && !tab.pathsSavedWithEdits.has(path)) {
            tab.pendingReloadPaths.delete(path);
            tab.pathsToReopen.delete(path);
            entry.savedContentOrUnknown = undefined;
            this.warnChangedUnderEdits(path, onDisk.version);
            return;
        }
        if (!editingHere) return;
        tab.pendingReloadPaths.delete(path);
        tab.pathsSavedWithEdits.delete(path);
        tab.pathsToReopen.delete(path);
        await this.reloadEntry(tab, entry, path, onDisk);
    }

    private warnChangedUnderEdits(path: string, version: ProjectFileVersion): void {
        if (this.warnedVersions.get(path) === version) return;
        this.warnedVersions.set(path, version);
        this.workspace.notice("warn", `${path} changed on disk; ${this.workspace.readOnly ? GUEST_KEEPS_UNSAVED : EDITOR_KEEPS_UNSAVED}`);
    }

    private async reloadEntry(tab: EditorSceneTab, entry: SceneEntry, path: string, onDisk: VersionedText): Promise<void> {
        const before = await this.workspace.request({op: "listEntities"});
        const selection = this.workspace.selection;
        const replacesWorld = tab.loadedScenes().every(other => other === entry);
        if (replacesWorld) {
            tab.bindScene(entry, (await this.workspace.request({op: "loadScene", sceneText: onDisk.text, path})).sceneId);
        } else {
            const wasActive = entry.sceneId !== null && this.worldScenes.activeSceneId === entry.sceneId;
            if (entry.sceneId !== null) await this.workspace.request({op: "unloadScene", sceneId: entry.sceneId});
            tab.bindScene(entry, (await this.workspace.request({op: "loadScene", sceneText: onDisk.text, path, additive: true})).sceneId);
            if (wasActive) tab.bindScene(entry, (await this.workspace.request({op: "setActiveScene", scene: sceneRefOf(entry)})).sceneId);
        }
        entry.loaded = true;
        markUnchanged(entry);
        tab.history.undo.clearSceneSteps();
        this.loadedFromDisk(path, onDisk.version);
        await this.rememberUneditedContents(tab);
        if (replacesWorld) this.workspace.worldReplaced();
        this.workspace.select(selectionAfterReload(before, await this.workspace.request({op: "listEntities"}), selection));
        this.workspace.notice("info", `Reloaded ${path}, which changed on disk`);
        this.changed();
    }

    private loadedFromDisk(path: string, version: ProjectFileVersion): void {
        this.rememberDiskVersion(path, version);
        this.workspace.collaboration?.sceneLoaded(normalizeProjectPath(path), version);
    }

    private rememberDiskVersion(path: string, version: ProjectFileVersion): void {
        this.versionsSeen++;
        this.versions().remember(path, version);
        this.warnedVersions.delete(path);
    }

    private async askSavePath(entry: SceneEntry): Promise<string | undefined> {
        const files = this.files();
        const prefab = this.tabs.active.kind === "prefab";
        const extension = prefab ? PREFAB_EXTENSION : SCENE_EXTENSION;
        const listed = await files.list();
        const existing = allProjectPaths(listed);
        const folder = entry.path === null ? (prefab ? PREFABS_FOLDER : SCENES_FOLDER) : parentFolderOf(entry.path);
        const pathOf = (chosenFolder: string, name: string) => joinProjectPath(chosenFolder, `${name.trim()}${extension}`);
        const chosen = await this.services.prompts.askForSavePath({
            title: prefab ? "Save prefab as" : "Save scene as",
            folders: projectFolderPaths(listed, [folder]),
            folder,
            name: entry.path === null ? DEFAULT_SCENE_STEM : stemOf(entry.path),
            extension,
            rootLabel: files.rootLabel,
            confirmText: "Save",
            validate: (chosenFolder, name) => fileNameProblem(name) ?? this.openElsewhereProblem(pathOf(chosenFolder, name), entry),
        });
        if (chosen === undefined) return undefined;
        const path = pathOf(chosen.folder, chosen.name);
        if (existing.has(path) && path !== entry.path) {
            const replace = await this.services.prompts.askForChoice({
                title: "Replace file",
                message: `${path} already exists. Replace it?`,
                choices: [{label: "Replace", value: true, primary: true}],
            });
            if (replace !== true) return undefined;
        }
        if (chosen.folder !== ROOT_FOLDER_PATH && !existing.has(chosen.folder)) {
            try {
                await files.makeDirectory(chosen.folder);
            } catch (error) {
                this.workspace.reportError(error);
            }
        }
        return path;
    }

    private openElsewhereProblem(path: string, entry: SceneEntry): string | undefined {
        for (const tab of this.tabs.tabs) {
            const holder = tab.entryWithPath(path);
            if (holder !== undefined && holder !== entry) return `${path} is open in the ${tab.name} tab; close it there first`;
        }
        return undefined;
    }

    private async writeStartScene(path: string): Promise<void> {
        const files = this.files();
        const edit = manifestWithStartScene(await files.readText(PROJECT_MANIFEST_FILE), path);
        if (!edit.ok) throw new Error(`${PROJECT_MANIFEST_FILE}: ${edit.problems.join("; ")}`);
        await files.write(PROJECT_MANIFEST_FILE, edit.text);
        this.start = normalizeProjectPath(path);
        this.changed();
    }

    private askToSave(message: string): Promise<SaveChoice | undefined> {
        return this.services.prompts.askForChoice<SaveChoice>({title: "Unsaved changes", message, choices: SAVE_CHOICES});
    }

    private requireEditing(action: string): boolean {
        if (this.workspace.closed) return false;
        if (this.workspace.mode === "edit") return true;
        this.workspace.notice("warn", `Stop the game to ${action}`);
        return false;
    }

    private requireWritable(): boolean {
        if (!this.workspace.readOnly) return true;
        this.workspace.notice("warn", this.workspace.readOnlyTexts.refusal);
        return false;
    }

    private rememberRecent(path: string): void {
        this.services.storage.write(RECENT_SCENES_STORAGE_KEY, withRecentScene(this.services.storage.read(RECENT_SCENES_STORAGE_KEY), this.projectKey(), path));
    }

    private worldReplaced(): void {
        this.workspace.worldReplaced();
        this.changed();
    }

    private changed(): void {
        this.workspace.emit("document");
    }

    private files(): ProjectFileSystem {
        return this.workspace.session.files;
    }

    private versions(): LoadedFileVersions {
        return this.workspace.fileVersions;
    }

    public projectKey(): string {
        const {name, storageKey} = this.workspace.session.project;
        return storageKey ?? recentScenesProjectKey(name, this.files().rootLabel);
    }
}
