import {clickedSelection, emptyListSelection, retainedSelection} from "../../engine/ui/selection/listSelection";
import type {ListSelection, SelectionModifiers} from "../../engine/ui/selection/listSelection";
import type {ProjectEntry} from "../project/projectFileSystem";
import type {EditorPrompts} from "./editorPrompts";
import type {EditorSession} from "./editorSession";
import type {EditorWorkspace} from "./editorWorkspace";
import {allProjectPaths, buildProjectTree, fileNameProblem, findFolder, isAncestorFolder, isHiddenProjectPath, joinProjectPath, normalizeProjectPath, parentFolderOf, projectFileKind, ROOT_FOLDER_PATH, shownProjectEntries} from "./projectFiles";
import type {ProjectFolder, ProjectItemKind, ProjectItemRef} from "./projectFiles";
import {reactToChangedFiles} from "./projectFileReactions";
import {projectFileEntry, shownProjectItems} from "./projectListing";
import {ProjectThumbnailQueue} from "./projectThumbnailQueue";
import {isProjectSearchActive} from "./projectSearch";

export type ProjectPanelTopic = "listing" | "selection" | "reveal";

export interface ProjectPanelServices {
    readonly prompts: EditorPrompts;
    readonly rebuildsOnCodeChange: boolean;

    openBlueprint?(path: string): void;
}

const NO_SEARCH = "";
const NOTHING_TO_UNSUBSCRIBE = (): void => undefined;

export class ProjectPanelState {
    public readonly thumbnails: ProjectThumbnailQueue;
    protected entriesShown: readonly ProjectEntry[] = [];
    protected rootShown: ProjectFolder = buildProjectTree([]);
    protected folderShown = ROOT_FOLDER_PATH;
    protected searchShown = NO_SEARCH;
    protected selectionShown: ListSelection<string> = emptyListSelection();
    protected readonly expanded = new Set<string>([ROOT_FOLDER_PATH]);
    private items: readonly ProjectItemRef[] | undefined;
    private shownStartScene: string | null = null;
    private listingVersionShown = 0;
    private selectionVersionShown = 0;
    private readonly listeners = new Map<ProjectPanelTopic, Set<() => void>>();
    private readonly unsubscribes: (() => void)[];
    private unsubscribeFiles = NOTHING_TO_UNSUBSCRIBE;
    private sessionBound: EditorSession | undefined;
    private loading: Promise<void> | undefined;
    private loadAgain = false;

    public constructor(public readonly workspace: EditorWorkspace, public readonly services: ProjectPanelServices) {
        this.thumbnails = new ProjectThumbnailQueue(path => workspace.session.files.read(path));
        this.unsubscribes = [
            workspace.on("reveal", () => {
                const path = workspace.revealedPath;
                if (path !== undefined) this.reveal(path);
            }),
            workspace.on("document", () => {
                if (workspace.scenes.startScene !== this.shownStartScene) this.listingChanged();
            }),
            workspace.on("files", () => void this.reload()),
        ];
    }

    public get entries(): readonly ProjectEntry[] {
        return this.entriesShown;
    }

    public get root(): ProjectFolder {
        return this.rootShown;
    }

    public get currentFolder(): string {
        return this.folderShown;
    }

    public get search(): string {
        return this.searchShown;
    }

    public get searching(): boolean {
        return isProjectSearchActive(this.searchShown);
    }

    public get selection(): ListSelection<string> {
        return this.selectionShown;
    }

    public get selectedPaths(): readonly string[] {
        return this.selectionShown.selected;
    }

    public get primaryPath(): string | undefined {
        return this.selectionShown.selected[this.selectionShown.selected.length - 1];
    }

    public get listingVersion(): number {
        return this.listingVersionShown;
    }

    public get selectionVersion(): number {
        return this.selectionVersionShown;
    }

    public get boundSession(): EditorSession | undefined {
        return this.sessionBound;
    }

    public get startScene(): string | null {
        return this.workspace.scenes.startScene;
    }

    public on(topic: ProjectPanelTopic, listener: () => void): () => void {
        let set = this.listeners.get(topic);
        if (set === undefined) this.listeners.set(topic, set = new Set());
        set.add(listener);
        return () => set!.delete(listener);
    }

    public shownItems(): readonly ProjectItemRef[] {
        return this.items ??= shownProjectItems({entries: this.entriesShown, root: this.rootShown, folder: this.folderShown, search: this.searchShown});
    }

    public fileEntry(path: string): ProjectEntry | undefined {
        return projectFileEntry(this.entriesShown, path);
    }

    public kindOf(path: string): ProjectItemKind {
        return this.fileEntry(path) === undefined ? "folder" : projectFileKind(path);
    }

    public existingPaths(): Set<string> {
        return allProjectPaths(this.entriesShown);
    }

    public nameProblem(folder: string, name: string): string | undefined {
        const problem = fileNameProblem(name);
        if (problem !== undefined) return problem;
        return this.existingPaths().has(joinProjectPath(folder, name.trim())) ? `${name.trim()} already exists here` : undefined;
    }

    public isExpanded(folder: string): boolean {
        return this.expanded.has(folder);
    }

    public bind(): void {
        this.unsubscribeFiles();
        this.workspace.inspectFile(undefined);
        const session = this.sessionBound = this.workspace.session;
        this.unsubscribeFiles = session.files.onChange(change => {
            void this.reload();
            reactToChangedFiles(this.workspace, change.paths);
        });
        void this.reload();
    }

    public dispose(): void {
        this.unsubscribeFiles();
        this.unsubscribeFiles = NOTHING_TO_UNSUBSCRIBE;
        for (const unsubscribe of this.unsubscribes.splice(0)) unsubscribe();
    }

    public reload(): Promise<void> {
        this.loadAgain = true;
        this.loading ??= this.loadUntilCurrent();
        return this.loading;
    }

    public setSearch(text: string): void {
        if (text === this.searchShown) return;
        this.searchShown = text;
        this.listingChanged();
    }

    public openFolder(path: string): void {
        if (isHiddenProjectPath(path)) return;
        this.searchShown = NO_SEARCH;
        this.folderShown = normalizeProjectPath(path);
        this.expanded.add(this.folderShown);
        this.listingChanged();
    }

    public setExpanded(folder: string, open: boolean): void {
        if (this.expanded.has(folder) === open) return;
        if (open) this.expanded.add(folder);
        else this.expanded.delete(folder);
        this.listingChanged();
    }

    public reveal(path: string): void {
        const normalized = normalizeProjectPath(path);
        if (isHiddenProjectPath(normalized)) return;
        this.searchShown = NO_SEARCH;
        this.folderShown = parentFolderOf(normalized);
        for (let folder = this.folderShown; ; folder = parentFolderOf(folder)) {
            this.expanded.add(folder);
            if (folder === ROOT_FOLDER_PATH) break;
        }
        this.listingChanged();
        this.showSelection({selected: [normalized], anchor: normalized});
        this.emit("reveal");
    }

    public select(selection: ListSelection<string>): void {
        const primary = selection.selected[selection.selected.length - 1];
        this.workspace.inspectFile(primary === undefined ? undefined : this.fileEntry(primary));
        this.showSelection(selection);
    }

    public clickItem(path: string, modifiers: SelectionModifiers): void {
        this.select(clickedSelection(this.shownItems().map(item => item.path), this.selectionShown, path, modifiers));
    }

    public selectAll(): void {
        this.select({selected: this.shownItems().map(item => item.path), anchor: this.selectionShown.anchor});
    }

    public followMoves(before: ListSelection<string>, renamed: ReadonlyMap<string, string>): void {
        const anchor = before.anchor;
        this.selectionShown = {selected: before.selected.map(path => renamed.get(path) ?? path), anchor: anchor === undefined ? undefined : renamed.get(anchor) ?? anchor};
    }

    public leaveRemovedFolders(removed: readonly string[]): void {
        const removedShown = removed.find(path => isAncestorFolder(path, this.folderShown));
        if (removedShown !== undefined) this.folderShown = parentFolderOf(removedShown);
    }

    protected listingChanged(): void {
        this.items = undefined;
        this.shownStartScene = this.workspace.scenes.startScene;
        this.listingVersionShown++;
        const inspected = this.workspace.inspectedFile;
        if (inspected !== undefined) this.workspace.updateInspectedFile(this.fileEntry(inspected.path));
        this.emit("listing");
    }

    private showSelection(selection: ListSelection<string>): void {
        this.selectionShown = selection;
        this.selectionVersionShown++;
        this.emit("selection");
    }

    private emit(topic: ProjectPanelTopic): void {
        for (const listener of [...this.listeners.get(topic) ?? []]) listener();
    }

    private async loadUntilCurrent(): Promise<void> {
        try {
            while (this.loadAgain) {
                this.loadAgain = false;
                await this.loadEntries();
            }
        } finally {
            this.loading = undefined;
        }
    }

    private async loadEntries(): Promise<void> {
        try {
            this.entriesShown = await this.workspace.session.files.list();
            this.rootShown = buildProjectTree(shownProjectEntries(this.entriesShown));
            if (findFolder(this.rootShown, this.folderShown) === undefined) this.folderShown = ROOT_FOLDER_PATH;
            const present = this.existingPaths();
            this.selectionShown = retainedSelection(this.selectionShown, path => present.has(path));
            this.listingChanged();
        } catch (error) {
            this.workspace.reportError(error);
        }
    }
}
