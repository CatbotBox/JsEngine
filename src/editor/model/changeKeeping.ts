import {errorText} from "../../engine/debugging/errorText";
import {changesToKeep, holdsChanges, namesOfChanges, namesText, NOTHING_KEPT, restoreKeptChanges, sameChanges} from "./keptChanges";
import type {ChangedDocuments, KeptChanges, RestoringDocuments} from "./keptChanges";
import type {KeptChangeRecords, KeptFor, LeftRecord} from "./keptChangeRecords";
import {askToBringBack, besideSharedScenes} from "./keptChangesOffer";

export const KEEP_CHECK_INTERVAL_MS = 1_000;
export const KEEP_INTERVAL_MS = 5_000;
export const KEEP_TIME_SHARE = 0.02;

const ANY_TIME_MS = -Infinity;
const NO_TEXTS: ReadonlyMap<string, string> = new Map();

export interface ChangeKeepingServices {
    readonly documents: () => ChangedDocuments;
    readonly openSettings: RestoringDocuments["openSettings"];
    readonly now?: () => number;
}

function together(first: KeptChanges, second: KeptChanges): KeptChanges {
    return {
        sceneTabs: [...first.sceneTabs, ...second.sceneTabs],
        blueprints: [...first.blueprints, ...second.blueprints],
        dataAssets: [...first.dataAssets, ...second.dataAssets],
        code: [...first.code, ...second.code],
        settings: first.settings ?? second.settings,
    };
}

export class ChangeKeeping {
    private readonly now: () => number;
    private timer: ReturnType<typeof setInterval> | undefined;
    private keeping: Promise<void> = Promise.resolve();
    private busy = false;
    private kept: KeptChanges = NOTHING_KEPT;
    private notBeforeMs = ANY_TIME_MS;
    private failureTold = false;

    public constructor(private readonly records: KeptChangeRecords, private readonly services: ChangeKeepingServices) {
        this.now = services.now ?? Date.now;
    }

    public start(): void {
        this.timer ??= setInterval(() => void this.check(), KEEP_CHECK_INTERVAL_MS);
    }

    public stop(): void {
        clearInterval(this.timer);
        this.timer = undefined;
    }

    public async discard(): Promise<void> {
        this.stop();
        await this.keeping;
        this.records.clear();
    }

    public async check(): Promise<void> {
        if (this.busy) return;
        await this.keep("nextOpening").catch(error => this.tellFailure(errorText(error)));
    }

    public async keepForReload(): Promise<void> {
        this.stop();
        await this.keeping;
        await this.keep("reload");
        await this.records.flush();
        if (this.records.failure !== undefined) throw new Error(this.records.failure);
    }

    public async bringBack(): Promise<void> {
        const left = await this.records.leftByEndedEditors(), reloaded = left.find(record => record.keptFor === "reload");
        if (left.length === 0) return;
        const {workspace} = this.services.documents();
        await workspace.collaboration?.whenCaughtUp();
        const loadedTexts = await workspace.scenes.loadedTexts().catch(() => NO_TEXTS);
        const sharedWithOthers = (): boolean => workspace.collaboration?.sharesWithOthers === true;
        if (reloaded !== undefined) {
            const changes = sharedWithOthers() ? besideSharedScenes(reloaded.changes, loadedTexts) : reloaded.changes;
            return holdsChanges(changes) ? this.restore(reloaded, changes, NOTHING_KEPT) : this.records.remove(reloaded);
        }
        for (const [index, record] of left.entries()) {
            const answer = await askToBringBack({record, sharedWithOthers, loadedTexts}, workspace.prompts, workspace.session.files);
            if (answer.kind === "later") return;
            if (answer.kind === "bringBack") {
                await this.restore(record, answer.now, answer.later);
                const others = left.slice(index + 1);
                if (others.length > 0) workspace.notice("info", `Older unsaved changes are offered the next time the project opens: ${namesText([...new Set(others.flatMap(other => namesOfChanges(other.changes)))])}`);
                return;
            }
            this.records.remove(record);
        }
    }

    private async restore(record: LeftRecord, changes: KeptChanges, later: KeptChanges): Promise<void> {
        const failed = await restoreKeptChanges({...this.services.documents(), openSettings: this.services.openSettings}, changes);
        await this.keep("nextOpening");
        const remaining = holdsChanges(this.kept) ? together(later, failed) : record.changes;
        if (holdsChanges(remaining)) this.records.replace(record, remaining);
        else this.records.remove(record);
    }

    private keep(keptFor: KeptFor): Promise<void> {
        this.busy = true;
        const keeping = this.keepNow(keptFor).finally(() => this.busy = false);
        this.keeping = keeping.catch(() => undefined);
        return keeping;
    }

    private async keepNow(keptFor: KeptFor): Promise<void> {
        const documents = this.services.documents(), forReload = keptFor === "reload";
        if (!forReload && !this.due(documents)) return;
        if (forReload) await documents.workspace.markEditedScenes();
        const tookMs = await documents.workspace.readEdits().catch(() => undefined), changes = changesToKeep(documents);
        if (tookMs === undefined || changes === undefined) {
            if (forReload) throw new Error("a changed scene could not be read");
            return;
        }
        if (!forReload && sameChanges(changes, this.kept)) return;
        if (holdsChanges(changes)) await this.records.store({keptAtMs: this.now(), keptFor, changes});
        else this.records.clear();
        this.kept = changes;
        this.notBeforeMs = this.now() + Math.max(KEEP_INTERVAL_MS, tookMs / KEEP_TIME_SHARE);
        if (this.records.failure !== undefined) this.tellFailure(this.records.failure);
    }

    private due({workspace, blueprints, dataAssets, code, settings}: ChangedDocuments): boolean {
        const unsaved = workspace.scenes.dirty || blueprints?.anyDirty === true || dataAssets?.dirty === true || code?.anyDirty === true || settings?.changesToKeep() !== undefined;
        return unsaved ? this.now() >= this.notBeforeMs : holdsChanges(this.kept);
    }

    private tellFailure(reason: string): void {
        if (this.failureTold) return;
        this.failureTold = true;
        this.services.documents().workspace.notice("warn", `Unsaved changes cannot be kept in case the editor ends, so save often: ${reason}`);
    }
}
