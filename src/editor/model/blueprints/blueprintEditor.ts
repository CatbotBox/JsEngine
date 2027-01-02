import {writeAskingOnConflict} from "../fileConflicts";
import type {KeptText} from "../keptChanges";
import {normalizeProjectPath} from "../projectFiles";
import {blueprintStateOf, readBlueprint, savedTextOf, writeUnchangedBlueprint} from "./blueprintFileAccess";
import type {BlueprintSave, BlueprintWrite, LoadedBlueprint} from "./blueprintFileAccess";
import {BlueprintGraphEditing} from "./blueprintGraphEditing";
import {errorText} from "../../../engine/debugging/errorText";

export class BlueprintEditor extends BlueprintGraphEditing {
    private readonly work = new Set<Promise<void>>();
    private readonly saveListeners = new Set<(save: BlueprintSave) => Promise<void>>();
    private readonly removalListeners = new Set<() => void>();
    private savedText: string | undefined;
    private loadProblem: string | undefined;
    private diskChanged = false;
    private loadsStarted = 0;

    public get dirty(): boolean {
        return this.shownState !== undefined && this.memos.textOf(this.shownState) !== this.savedText;
    }

    public get problem(): string | undefined {
        return this.loadProblem;
    }

    public get changedOnDisk(): boolean {
        return this.diskChanged;
    }

    public load(): Promise<void> {
        return this.track(this.loadFromDisk());
    }

    public revert(): Promise<void> {
        return this.load();
    }

    public changesToKeep(): KeptText | undefined {
        const state = this.shownState;
        return state === undefined || !this.dirty ? undefined : {path: this.path, text: this.memos.textOf(state), baseVersion: this.host.fileVersions.of(this.path)};
    }

    public restoreChanges({text, baseVersion}: KeptText): void {
        const versions = this.host.fileVersions;
        if (baseVersion !== undefined && baseVersion !== versions.of(this.path)) {
            versions.remember(this.path, baseVersion);
            this.diskChanged = true;
        }
        this.adopt(blueprintStateOf(text, this.path));
        this.feed.requestNow();
    }

    public save(): Promise<boolean> {
        return this.saveWith(writeAskingOnConflict);
    }

    public saveUnlessChangedOnDisk(): Promise<boolean> {
        return this.saveWith(writeUnchangedBlueprint);
    }

    public onSaved(listener: (save: BlueprintSave) => Promise<void>): () => void {
        this.saveListeners.add(listener);
        return () => this.saveListeners.delete(listener);
    }

    public onRemoved(listener: () => void): () => void {
        this.removalListeners.add(listener);
        return () => this.removalListeners.delete(listener);
    }

    public fileChanged(): void {
        if (this.dirty) void this.track(this.noteChangedOnDisk());
        else void this.load();
    }

    public projectChanged(): void {
        this.feed.requestSoon();
    }

    public async whenSettled(): Promise<void> {
        do {
            await Promise.allSettled([...this.work]);
            await this.feed.whenSettled();
        } while (this.work.size > 0);
    }

    private async saveWith(write: BlueprintWrite): Promise<boolean> {
        const state = this.shownState;
        if (state === undefined || this.disposed) return false;
        const text = this.memos.textOf(state), savedText = this.savedText;
        try {
            const outcome = await this.track(write(this.host, this.path, text));
            if (outcome === "reloadTheirs") await this.revert();
            if (outcome !== "saved") return false;
        } catch (error) {
            this.host.notice("error", `${this.path} was not saved: ${errorText(error)}`);
            return false;
        }
        this.savedText = text;
        this.diskChanged = false;
        this.host.notice("info", `Saved the blueprint ${this.path}`);
        this.changed();
        if (savedText !== undefined) await this.track(this.announceSave({path: this.path, savedText, text}));
        return true;
    }

    private track<T>(work: Promise<T>): Promise<T> {
        const tracked = work.then(() => undefined, () => undefined);
        this.work.add(tracked);
        void tracked.then(() => this.work.delete(tracked));
        return work;
    }

    private async announceSave(save: BlueprintSave): Promise<void> {
        await Promise.all([...this.saveListeners].map(listener => listener(save)));
    }

    private async loadFromDisk(): Promise<void> {
        const load = ++this.loadsStarted;
        const replaced = this.shownState;
        let loaded: LoadedBlueprint;
        try {
            loaded = await readBlueprint(this.host.files(), this.path);
        } catch (error) {
            if (load === this.loadsStarted && !this.disposed) await this.loadFailed(load, errorText(error));
            return;
        }
        if (load !== this.loadsStarted || this.disposed) return;
        if (this.shownState !== replaced && this.dirty) {
            this.diskChanged = true;
            this.changed();
            return;
        }
        this.host.fileVersions.remember(this.path, loaded.version);
        this.diskChanged = false;
        this.loadProblem = undefined;
        if (this.shownState !== undefined && loaded.text === this.savedText && !this.dirty) {
            this.changed();
            return;
        }
        this.savedText = loaded.text;
        if (this.shownState !== undefined) this.undo.clear();
        this.adopt(loaded.state);
        this.feed.requestNow();
    }

    private async loadFailed(load: number, problem: string): Promise<void> {
        const removed = this.shownState !== undefined && await this.removedFromDisk();
        if (load !== this.loadsStarted || this.disposed) return;
        if (removed && !this.dirty) {
            for (const listener of [...this.removalListeners]) listener();
            return;
        }
        if (this.shownState === undefined) this.loadProblem = problem;
        else {
            this.diskChanged = true;
            this.host.notice("warn", `${this.path} changed on disk and cannot be read, so the open graph is kept: ${problem}`);
        }
        this.changed();
    }

    private async removedFromDisk(): Promise<boolean> {
        const entries = await this.host.files().list().catch(() => undefined);
        return entries !== undefined && !entries.some(entry => normalizeProjectPath(entry.path) === this.path);
    }

    private async noteChangedOnDisk(): Promise<void> {
        const text = await this.host.files().readText(this.path).catch(() => undefined);
        if (this.disposed || (text !== undefined && savedTextOf(text, this.path) === this.savedText)) return;
        if (!this.dirty) {
            await this.loadFromDisk();
            return;
        }
        this.diskChanged = true;
        this.changed();
    }
}
