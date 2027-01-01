import {PROJECT_MANIFEST_FILE} from "../../../engine/project/projectManifest";
import type {ChoiceOption} from "../editorPrompts";
import type {KeptText} from "../keptChanges";
import {isHiddenProjectPath, normalizeProjectPath, projectFileKind} from "../projectFiles";
import type {ProjectFileKind} from "../projectFiles";
import type {ResourceFieldReferences, ResourceFieldRename} from "../resourceFieldRename";
import {BlueprintEditor} from "./blueprintEditor";
import type {BlueprintEditorHost} from "./blueprintFileAccess";
import {propagateBlueprintRenames, propagateResourceFieldRename} from "./blueprintRenamePropagation";

type CloseChoice = "save" | "discard";

export const UNSAVED_BLUEPRINT_TITLE = "Unsaved changes";

const CLOSE_CHOICES: readonly ChoiceOption<CloseChoice>[] = [{label: "Save", value: "save", primary: true}, {label: "Don't save", value: "discard"}];
const NOT_SUBSCRIBED = (): void => undefined;
const SAVE_ALL_PASSES = 3;
const KINDS_IN_PALETTES: ReadonlySet<ProjectFileKind> = new Set<ProjectFileKind>(["dataAsset", "blueprint", "code"]);

function changesPalettes(path: string): boolean {
    return path === PROJECT_MANIFEST_FILE || (KINDS_IN_PALETTES.has(projectFileKind(path)) && !isHiddenProjectPath(path));
}

export class BlueprintEditors implements ResourceFieldReferences {
    public clipboard: string | undefined;
    private readonly opened = new Map<string, BlueprintEditor>();
    private readonly stops = new Map<string, () => void>();
    private readonly listeners = new Set<() => void>();
    private activePath: string | undefined;
    private unsubscribeFiles = NOT_SUBSCRIBED;

    public constructor(private readonly host: BlueprintEditorHost) {
        this.rebind();
    }

    public get paths(): readonly string[] {
        return [...this.opened.keys()];
    }

    public get active(): BlueprintEditor | undefined {
        return this.activePath === undefined ? undefined : this.opened.get(this.activePath);
    }

    public get anyDirty(): boolean {
        return [...this.opened.values()].some(editor => editor.dirty);
    }

    public get unsavedPaths(): string[] {
        return [...this.opened].flatMap(([path, editor]) => editor.dirty ? [path] : []);
    }

    public editorOf(path: string): BlueprintEditor | undefined {
        return this.opened.get(normalizeProjectPath(path));
    }

    public async open(path: string): Promise<BlueprintEditor> {
        const normalized = normalizeProjectPath(path);
        this.activePath = normalized;
        const existing = this.opened.get(normalized);
        if (existing !== undefined) {
            this.changed();
            if (existing.problem !== undefined) await existing.load();
            return existing;
        }
        const editor = new BlueprintEditor(normalized, this.host);
        this.opened.set(normalized, editor);
        const stopChanges = editor.onChange(() => this.changed());
        const stopSaves = editor.onSaved(save => propagateBlueprintRenames(this.host, each => this.editorOf(each), save));
        const stopRemovals = editor.onRemoved(() => void this.closeRemoved(normalized));
        this.stops.set(normalized, () => {
            stopChanges();
            stopSaves();
            stopRemovals();
        });
        this.changed();
        await editor.load();
        return editor;
    }

    public activate(path: string): void {
        const normalized = normalizeProjectPath(path);
        if (!this.opened.has(normalized) || this.activePath === normalized) return;
        this.activePath = normalized;
        this.changed();
    }

    public async close(path: string): Promise<boolean> {
        const normalized = normalizeProjectPath(path);
        const editor = this.opened.get(normalized);
        if (editor === undefined) return true;
        if (editor.dirty) {
            const choice = await this.host.prompts.askForChoice<CloseChoice>({title: UNSAVED_BLUEPRINT_TITLE, message: `${normalized} has unsaved changes.`, choices: CLOSE_CHOICES});
            if (choice === undefined || (choice === "save" && !(await editor.save()))) return false;
            if (this.opened.get(normalized) !== editor) return true;
        }
        const paths = this.paths, index = paths.indexOf(normalized);
        this.stops.get(normalized)?.();
        this.stops.delete(normalized);
        this.opened.delete(normalized);
        editor.dispose();
        if (this.activePath === normalized) {
            const remaining = this.paths;
            this.activePath = remaining[Math.min(index, remaining.length - 1)];
        }
        this.changed();
        return true;
    }

    public async saveAll(): Promise<void> {
        const unsaved = new Set<BlueprintEditor>();
        for (let pass = 0; pass < SAVE_ALL_PASSES; pass++) {
            const dirty = [...this.opened.values()].filter(editor => editor.dirty && !unsaved.has(editor));
            if (dirty.length === 0) return;
            for (const editor of dirty) if (editor.dirty && !(await editor.save())) unsaved.add(editor);
        }
    }

    public renameField(rename: ResourceFieldRename): Promise<void> {
        return propagateResourceFieldRename(this.host, path => this.editorOf(path), rename);
    }

    public changesToKeep(): KeptText[] {
        return [...this.opened.values()].flatMap(editor => editor.changesToKeep() ?? []);
    }

    public async restoreChanges(kept: KeptText): Promise<void> {
        const editor = await this.open(kept.path);
        if (editor.problem !== undefined) throw new Error(editor.problem);
        editor.restoreChanges(kept);
    }

    public onChange(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    public async whenSettled(): Promise<void> {
        await Promise.all([...this.opened.values()].map(editor => editor.whenSettled()));
    }

    public rebind(): void {
        this.unsubscribeFiles();
        this.unsubscribeFiles = this.host.files().onChange(change => this.filesChanged(change.paths));
    }

    public dispose(): void {
        this.unsubscribeFiles();
        this.unsubscribeFiles = NOT_SUBSCRIBED;
        for (const stop of this.stops.values()) stop();
        for (const editor of this.opened.values()) editor.dispose();
        this.stops.clear();
        this.opened.clear();
        this.listeners.clear();
        this.activePath = undefined;
    }

    private async closeRemoved(path: string): Promise<void> {
        if (this.opened.has(path) && await this.close(path)) this.host.notice("info", `${path} was removed from the project, so its graph closed`);
    }

    private filesChanged(paths: readonly string[]): void {
        const changed = new Set(paths.map(normalizeProjectPath));
        for (const path of changed) this.opened.get(path)?.fileChanged();
        for (const [path, editor] of this.opened) if (!changed.has(path) && [...changed].some(changesPalettes)) editor.projectChanged();
    }

    private changed(): void {
        for (const listener of [...this.listeners]) listener();
    }
}
