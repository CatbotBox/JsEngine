import {DATA_ASSET_FILE_SUFFIX} from "../../engine/scene/dataAssetDocument";
import type {SceneJsonObject, SceneJsonValue} from "../../engine/scene";
import {dataAssetTypeOf, filesWithSuffixes} from "./assetChoices";
import {dataAssetText, fieldsToSave, fieldsToWrite, isDraftDirty, openDataAssetDraft, savedDraft, withDraftField} from "./dataAssetDrafts";
import type {DataAssetDraft, DataAssetListing} from "./dataAssetDrafts";
import type {EditorWorkspace} from "./editorWorkspace";
import {askForFileConflictChoice, conflictOf, versionToOverwrite, writeExpectingVersion} from "./fileConflicts";
import type {KeptText} from "./keptChanges";
import {readVersionedText} from "./loadedFileVersions";
import {normalizeProjectPath} from "./projectFiles";
import type {ResourceFieldReferences} from "./resourceFieldRename";
import {authorSchemaEdit} from "./schemaAuthoring";
import {draftWithSchemaEdit} from "./schemaDocuments";
import type {SchemaEdit} from "./schemaEdits";
import {errorText} from "../../engine/debugging/errorText";

export type DataAssetsChange = "all" | "draft";

export interface DataAssetsPanelHost {
    readonly references: ResourceFieldReferences;

    editing(): boolean;
}

const NO_DEFAULTS: SceneJsonObject = {};
const NO_SUBSCRIPTION = (): void => undefined;

export function unregisteredTypeText(type: string): string {
    return `${type} is not a resource type registered by this project's code, so this file cannot be edited here.`;
}

export class DataAssetsPanel {
    private readonly drafts = new Map<string, DataAssetDraft>();
    private readonly problems = new Map<string, string>();
    private readonly changedOnDisk = new Set<string>();
    private readonly defaultsByType = new Map<string, Promise<SceneJsonObject>>();
    private readonly changeListeners = new Set<(change: DataAssetsChange) => void>();
    private readonly dirtyListeners = new Set<() => void>();
    private readonly backgroundWork = new Set<Promise<void>>();
    private readonly latestLoads = new Map<string, number>();
    private readonly unsubscribes: (() => void)[];
    private loadsStarted = 0;
    private listed: readonly DataAssetListing[] = [];
    private selected: string | undefined;
    private unsubscribeFiles = NO_SUBSCRIPTION;
    private visible = false;
    private stale = true;
    private scanning = false;
    private scanAgain = false;
    private wasDirty = false;
    private schemasStale = false;

    public constructor(public readonly workspace: EditorWorkspace, private readonly host: DataAssetsPanelHost) {
        this.unsubscribes = [
            workspace.on("openDataAsset", () => {
                const path = workspace.openedDataAsset;
                if (path !== undefined) this.inBackground(this.open(path));
            }),
            workspace.on("schemas", () => this.schemasChanged()),
        ];
        this.rebind();
    }

    public get dirty(): boolean {
        return [...this.drafts.values()].some(isDraftDirty);
    }

    public get unsavedPaths(): string[] {
        return [...this.drafts.values()].filter(isDraftDirty).map(({path}) => path);
    }

    public get selectedPath(): string | undefined {
        return this.selected;
    }

    public get listings(): readonly DataAssetListing[] {
        return this.listed;
    }

    public get listingStale(): boolean {
        return this.stale;
    }

    public get openDrafts(): ReadonlyMap<string, DataAssetDraft> {
        return this.drafts;
    }

    public problemOf(path: string): string | undefined {
        return this.problems.get(path);
    }

    public isChangedOnDisk(path: string): boolean {
        return this.changedOnDisk.has(path);
    }

    public onChange(listener: (change: DataAssetsChange) => void): () => void {
        this.changeListeners.add(listener);
        return () => this.changeListeners.delete(listener);
    }

    public onDirtyChanged(listener: () => void): () => void {
        this.dirtyListeners.add(listener);
        return () => this.dirtyListeners.delete(listener);
    }

    public rebind(): void {
        this.unsubscribeFiles();
        this.unsubscribeFiles = this.workspace.session.files.onChange(change => this.filesChanged(change.paths));
        this.markListingStale();
    }

    public setVisible(visible: boolean): void {
        this.visible = visible;
        if (visible && this.stale) this.inBackground(this.scan());
    }

    public async whenSettled(): Promise<void> {
        while (this.backgroundWork.size > 0) await Promise.all([...this.backgroundWork]);
    }

    public async open(path: string): Promise<void> {
        const normalized = normalizeProjectPath(path);
        this.selected = normalized;
        if (!this.listed.some(listing => listing.path === normalized)) this.markListingStale();
        this.changed();
        if (!this.drafts.has(normalized)) await this.loadDraft(normalized);
        this.changed();
    }

    public async save(): Promise<void> {
        const draft = this.selected === undefined ? undefined : this.drafts.get(this.selected);
        if (draft !== undefined) await this.saveDraft(draft);
    }

    public async saveAll(): Promise<void> {
        for (const draft of [...this.drafts.values()].filter(isDraftDirty)) await this.saveDraft(draft);
    }

    private async saveDraft(draft: DataAssetDraft): Promise<void> {
        const {workspace} = this, {path} = draft;
        const description = workspace.resourceSchemas.get(draft.type);
        if (description === undefined) {
            workspace.notice("warn", unregisteredTypeText(draft.type));
            return;
        }
        try {
            const fields = fieldsToSave(draft, description, await this.defaultsOf(draft.type));
            if (!(await this.writeResolvingConflict(path, dataAssetText(draft, fieldsToWrite(draft, description, fields))))) return;
            this.drafts.set(path, savedDraft(this.drafts.get(path) ?? draft, fields));
            this.changedOnDisk.delete(path);
            workspace.notice("info", `Saved the data asset ${path}`);
        } catch (error) {
            workspace.reportError(error);
        }
        this.changed();
    }

    private async writeResolvingConflict(path: string, text: string): Promise<boolean> {
        const {session, fileVersions, prompts} = this.workspace;
        try {
            await writeExpectingVersion(session.files, fileVersions, path, text, fileVersions.of(path));
            return true;
        } catch (error) {
            const conflict = conflictOf(error);
            if (conflict === undefined) throw error;
            const choice = await askForFileConflictChoice(prompts, conflict);
            if (choice === "overwrite") {
                await writeExpectingVersion(session.files, fileVersions, path, text, versionToOverwrite(conflict));
                return true;
            }
            if (choice === "reload") await this.reloadDraft(path);
            else this.workspace.notice("info", `${path} was not saved; your changes are still open`);
            return false;
        }
    }

    public async revert(): Promise<void> {
        const path = this.selected;
        if (path !== undefined) await this.reloadDraft(path);
    }

    public changesToKeep(): KeptText[] {
        return [...this.drafts.values()].filter(isDraftDirty).map(draft => ({path: draft.path, text: dataAssetText(draft, draft.fields), baseVersion: this.workspace.fileVersions.of(draft.path)}));
    }

    public async restoreChanges({path, text, baseVersion}: KeptText): Promise<void> {
        await this.loadDraft(path);
        const draft = this.drafts.get(path), versions = this.workspace.fileVersions;
        if (draft === undefined) throw new Error(this.problems.get(path));
        const description = this.workspace.resourceSchemas.get(draft.type);
        const {fields} = openDataAssetDraft(path, text, description, description === undefined ? NO_DEFAULTS : await this.defaultsOf(description.typeName));
        this.drafts.set(path, {...draft, fields});
        if (baseVersion !== undefined && baseVersion !== versions.of(path)) {
            versions.remember(path, baseVersion);
            this.changedOnDisk.add(path);
        }
        this.selected ??= path;
        this.changed();
    }

    public refresh(): void {
        this.markListingStale();
    }

    public editField(path: string, key: string, value: SceneJsonValue): boolean {
        const current = this.drafts.get(path);
        if (current === undefined) return false;
        this.drafts.set(path, withDraftField(current, key, value));
        this.changed("draft");
        return true;
    }

    public async editSchema(label: string, edit: SchemaEdit): Promise<void> {
        const path = this.selected;
        if (path === undefined) return;
        const saved = await authorSchemaEdit(this.workspace, path, label, edit, this.host.references);
        const draft = this.drafts.get(path);
        if (saved === undefined || draft === undefined) return;
        this.drafts.set(path, draftWithSchemaEdit(draft, edit, saved));
        this.changedOnDisk.delete(path);
        this.changed();
    }

    public applyPendingSchemas(): void {
        if (this.schemasStale) this.reloadForSchemas();
    }

    public dispose(): void {
        this.unsubscribeFiles();
        this.unsubscribeFiles = NO_SUBSCRIPTION;
        for (const unsubscribe of this.unsubscribes.splice(0)) unsubscribe();
        this.changeListeners.clear();
        this.dirtyListeners.clear();
    }

    private changed(change: DataAssetsChange = "all"): void {
        if (change === "all" && this.schemasStale && !this.host.editing()) {
            this.reloadForSchemas();
            return;
        }
        for (const listener of [...this.changeListeners]) listener(change);
        const dirty = this.dirty;
        if (dirty === this.wasDirty) return;
        this.wasDirty = dirty;
        for (const listener of [...this.dirtyListeners]) listener();
    }

    private inBackground(work: Promise<void>): void {
        this.backgroundWork.add(work);
        const finished = (): void => {
            this.backgroundWork.delete(work);
        };
        work.then(finished, finished);
    }

    private async reloadDraft(path: string): Promise<void> {
        this.changedOnDisk.delete(path);
        if (this.selected === path) await this.loadDraft(path);
        else this.forgetDraft(path);
        this.changed();
    }

    private forgetDraft(path: string): void {
        this.latestLoads.set(path, ++this.loadsStarted);
        this.drafts.delete(path);
    }

    private markListingStale(): void {
        this.stale = true;
        if (this.visible) this.inBackground(this.scan());
    }

    private filesChanged(paths: readonly string[]): void {
        this.markListingStale();
        for (const path of new Set(paths.map(normalizeProjectPath))) {
            const draft = this.drafts.get(path);
            if (draft === undefined && !this.problems.has(path)) continue;
            this.problems.delete(path);
            if (draft !== undefined && isDraftDirty(draft)) this.inBackground(this.noteChangedOnDisk(path, draft));
            else this.inBackground(this.reloadDraft(path));
        }
    }

    private async noteChangedOnDisk(path: string, draft: DataAssetDraft): Promise<void> {
        const text = await this.workspace.session.files.readText(path).catch(() => undefined);
        if (text === dataAssetText(draft, draft.savedFields)) return;
        this.changedOnDisk.add(path);
        this.changed();
    }

    private schemasChanged(): void {
        if (this.host.editing()) this.schemasStale = true;
        else this.reloadForSchemas();
    }

    private reloadForSchemas(): void {
        this.schemasStale = false;
        this.defaultsByType.clear();
        for (const [path, draft] of [...this.drafts]) {
            if (!isDraftDirty(draft)) this.forgetDraft(path);
        }
        const selected = this.selected;
        if (selected !== undefined && !this.drafts.has(selected)) this.inBackground(this.loadDraft(selected).then(() => this.changed()));
        this.changed();
    }

    private defaultsOf(type: string): Promise<SceneJsonObject> {
        let defaults = this.defaultsByType.get(type);
        if (defaults === undefined) {
            defaults = this.workspace.request({op: "defaultResourceFields", typeName: type}).then(result => result.fields, () => NO_DEFAULTS);
            this.defaultsByType.set(type, defaults);
        }
        return defaults;
    }

    private async loadDraft(path: string): Promise<void> {
        const load = ++this.loadsStarted;
        this.latestLoads.set(path, load);
        const replaced = this.drafts.get(path);
        try {
            const {text, version} = await readVersionedText(this.workspace.session.files, path);
            const type = dataAssetTypeOf(text);
            const description = type === undefined ? undefined : this.workspace.resourceSchemas.get(type);
            const defaults = description === undefined ? NO_DEFAULTS : await this.defaultsOf(description.typeName);
            if (this.latestLoads.get(path) !== load) return;
            const current = this.drafts.get(path);
            if (current !== replaced && current !== undefined && isDraftDirty(current)) {
                this.changedOnDisk.add(path);
                return;
            }
            this.workspace.fileVersions.remember(path, version);
            this.drafts.set(path, openDataAssetDraft(path, text, description, defaults));
            this.problems.delete(path);
        } catch (error) {
            if (this.latestLoads.get(path) !== load) return;
            this.drafts.delete(path);
            this.problems.set(path, errorText(error));
        }
    }

    private async scan(): Promise<void> {
        if (this.scanning) {
            this.scanAgain = true;
            return;
        }
        this.scanning = true;
        this.stale = false;
        try {
            const files = this.workspace.session.files;
            const paths = filesWithSuffixes(await files.list(), [DATA_ASSET_FILE_SUFFIX]);
            this.listed = await Promise.all(paths.map(async path => {
                try {
                    return {path, type: dataAssetTypeOf(await files.readText(path))};
                } catch {
                    return {path, type: undefined};
                }
            }));
            this.changed();
        } catch (error) {
            this.workspace.reportError(error);
        } finally {
            this.scanning = false;
            if (this.scanAgain) {
                this.scanAgain = false;
                this.inBackground(this.scan());
            }
        }
    }
}
