import type {Entity} from "../../engine/core";
import type {EditorEntityDetails, EditorMode, EntitySystemsResult, ListEntitiesResult, PrefabOverridesResult} from "../editorProtocol";
import {EditorClientClosedError, EditorRequestError, EditorRequestTimeoutError} from "./editorClient";
import {entityListAfter} from "./entityListChanges";
import type {KnownEntityList} from "./entityListChanges";
import type {EditorRequester} from "./undoStack";

export interface SelectionDetails {
    readonly details: readonly EditorEntityDetails[];
    readonly overrides: PrefabOverridesResult | undefined;
    readonly overridesRoot: Entity | undefined;
    readonly systems: EntitySystemsResult | undefined;
}

export const EMPTY_SELECTION_DETAILS: SelectionDetails = {details: [], overrides: undefined, overridesRoot: undefined, systems: undefined};

export interface EditorRefreshTarget {
    client(): EditorRequester;

    selection(): readonly Entity[];

    wantsEntitySystems(): boolean;

    instanceRootOf(entity: Entity): Entity | undefined;

    showListing(listing: ListEntitiesResult): void;

    showSelectionDetails(selection: SelectionDetails): void;

    dropMissingFromSelection(missing: ReadonlySet<Entity>): void;

    reportError(error: unknown): void;

    sessionClosed(): void;
}

export const ENTITY_LIST_POLL_INTERVAL_MS = 500;
export const SELECTED_ENTITY_PLAY_POLL_INTERVAL_MS = 100;
export const MAX_INSPECTED_ENTITIES = 64;

type IntervalHandle = ReturnType<typeof setInterval>;

class CoalescedRefresh {
    private running = false;
    private runAgain = false;

    public constructor(private readonly refresh: () => Promise<void>) {
    }

    public trigger(): void {
        if (this.running) {
            this.runAgain = true;
            return;
        }
        this.running = true;
        void this.refresh().finally(() => {
            this.running = false;
            if (!this.runAgain) return;
            this.runAgain = false;
            this.trigger();
        });
    }
}

export class EditorRefresh {
    private mode: EditorMode = "edit";
    private tweenPreviewing = false;
    private editsStarted = 0;
    private editsInFlight = 0;
    private worldsReplaced = 0;
    private stopped = false;
    private timers: IntervalHandle[] = [];
    private known: KnownEntityList | undefined;
    private silenceReported = false;
    private readonly listRefresh = new CoalescedRefresh(() => this.refreshList());
    private readonly detailsRefresh = new CoalescedRefresh(() => this.refreshSelected());

    public constructor(private readonly target: EditorRefreshTarget) {
    }

    public start(): void {
        this.stopped = false;
        if (this.timers.length > 0) return;
        this.timers = [
            setInterval(() => this.listRefresh.trigger(), ENTITY_LIST_POLL_INTERVAL_MS),
            setInterval(() => {
                if (this.mode === "play" || this.tweenPreviewing) this.detailsRefresh.trigger();
            }, SELECTED_ENTITY_PLAY_POLL_INTERVAL_MS),
        ];
        this.refreshAll();
    }

    public stop(): void {
        this.stopped = true;
        for (const timer of this.timers) clearInterval(timer);
        this.timers = [];
    }

    public setMode(mode: EditorMode): void {
        this.mode = mode;
    }

    public setTweenPreviewing(previewing: boolean): void {
        this.tweenPreviewing = previewing;
    }

    public worldReplaced(): void {
        this.worldsReplaced++;
    }

    public selectionChanged(): void {
        this.detailsRefresh.trigger();
    }

    public async editing<T>(work: () => Promise<T>): Promise<T> {
        this.editsStarted++;
        this.editsInFlight++;
        try {
            return await work();
        } finally {
            this.editsInFlight--;
            if (this.editsInFlight === 0) this.refreshAll();
        }
    }

    public refreshAll(): void {
        this.listRefresh.trigger();
        this.detailsRefresh.trigger();
    }

// A read is dropped when an edit started or is in flight since it was sent: its answer predates that edit.
    private isCurrent(generation: number): boolean {
        return !this.stopped && this.editsInFlight === 0 && generation === this.editsStarted;
    }

    private async refreshList(): Promise<void> {
        if (this.stopped) return;
        const generation = this.editsStarted, world = this.worldsReplaced;
        try {
            const answer = await this.target.client().request({op: "listEntityChanges", since: this.known?.listing ?? null});
            if (world !== this.worldsReplaced) return;
            this.silenceReported = false;
            const {entities} = this.known = entityListAfter(this.known, answer);
            if (this.isCurrent(generation)) this.target.showListing({...answer, entities});
        } catch (error) {
            this.fail(error, world);
        }
    }

    private async detailsOf(entity: Entity): Promise<EditorEntityDetails | undefined> {
        try {
            return await this.target.client().request({op: "getEntity", entity});
        } catch (error) {
            if (error instanceof EditorRequestError) return undefined;
            throw error;
        }
    }

    private async overridesOf(root: Entity | undefined): Promise<PrefabOverridesResult | undefined> {
        if (root === undefined) return undefined;
        try {
            return await this.target.client().request({op: "getPrefabOverrides", entity: root});
        } catch (error) {
            if (error instanceof EditorRequestError) return undefined;
            throw error;
        }
    }

    private async systemsOf(entity: Entity | undefined): Promise<EntitySystemsResult | undefined> {
        if (entity === undefined || !this.target.wantsEntitySystems()) return undefined;
        try {
            return await this.target.client().request({op: "getEntitySystems", entity});
        } catch (error) {
            if (error instanceof EditorRequestError) return undefined;
            throw error;
        }
    }

    private async refreshSelected(): Promise<void> {
        if (this.stopped) return;
        const selection = this.target.selection().slice(0, MAX_INSPECTED_ENTITIES);
        const generation = this.editsStarted, world = this.worldsReplaced;
        const primary = selection[selection.length - 1];
        const single = selection.length === 1 ? primary : undefined;
        const overridesRoot = single !== undefined ? this.target.instanceRootOf(single) : undefined;
        try {
            const [found, overrides, systems] = await Promise.all([
                Promise.all(selection.map(entity => this.detailsOf(entity))),
                this.overridesOf(overridesRoot),
                this.systemsOf(single),
            ]);
            if (world !== this.worldsReplaced || !this.isCurrent(generation) || !sameEntities(selection, this.target.selection().slice(0, MAX_INSPECTED_ENTITIES))) return;
            const missing = new Set(selection.filter((_, index) => found[index] === undefined));
            if (missing.size > 0) this.target.dropMissingFromSelection(missing);
            const details = found.filter((entry): entry is EditorEntityDetails => entry !== undefined);
            this.target.showSelectionDetails({details, overrides, overridesRoot, systems});
        } catch (error) {
            this.fail(error, world);
        }
    }

    private fail(error: unknown, world: number): void {
        if (this.stopped || world !== this.worldsReplaced) return;
        if (error instanceof EditorClientClosedError) {
            this.stop();
            this.target.sessionClosed();
            return;
        }
        const isSilence = error instanceof EditorRequestTimeoutError;
        if (isSilence && this.silenceReported) return;
        this.silenceReported ||= isSilence;
        this.target.reportError(error);
    }
}

function sameEntities(a: readonly Entity[], b: readonly Entity[]): boolean {
    return a.length === b.length && a.every((entity, index) => entity === b[index]);
}
