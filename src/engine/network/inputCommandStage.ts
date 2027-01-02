import {NO_VIEW_TICK} from "./inputCommandCodec";
import type {InputCommandReader, InputCommandSink} from "./inputCommandCodec";
import type {InputCommandLayout} from "./inputCommandLayout";
import type {ReplicatedComponentLayout} from "./replicationLayout";
import {StagedActionInput, StagedComponentInput} from "./stagedInputs";

export const NO_STAGED_TICK = 0;

const NO_VERSION = 0;
const NO_ENTRIES = 0;

interface Versioned {
    readonly version: number;
}

export class InputCommandStage implements InputCommandSink {
    private version = NO_VERSION;
    private _tick = NO_STAGED_TICK;
    private _viewTick = NO_VIEW_TICK;
    private _ackedSnapshotTick = NO_STAGED_TICK;
    private layout: InputCommandLayout | undefined;
    private readonly actionInputs = new Map<number, StagedActionInput>();
    private componentInputs: Map<number, StagedComponentInput>[] = [];
    private stagedActionInputCount = NO_ENTRIES;
    private stagedComponentCounts = new Int32Array(NO_ENTRIES);
    private readonly dropStale = (entry: Versioned, ghostId: number, entries: Map<number, Versioned>): void => {
        if (entry.version !== this.version) entries.delete(ghostId);
    };

    public get tick(): number {
        return this._tick;
    }

    public get viewTick(): number {
        return this._viewTick;
    }

    public get ackedSnapshotTick(): number {
        return this._ackedSnapshotTick;
    }

    public stage(reader: InputCommandReader, body: Uint8Array, layout: InputCommandLayout): void {
        if (layout !== this.layout) this.useLayout(layout);
        this.version++;
        this.stagedActionInputCount = NO_ENTRIES;
        this.stagedComponentCounts.fill(NO_ENTRIES);
        reader.read(body, layout, this);
        this._tick = reader.tick;
        this._viewTick = reader.viewTick;
        this._ackedSnapshotTick = reader.ackedSnapshotTick;
        if (this.actionInputs.size !== this.stagedActionInputCount) this.actionInputs.forEach(this.dropStale);
        const components = this.componentInputs, counts = this.stagedComponentCounts;
        for (let c = 0; c < components.length; c++) {
            if (components[c].size !== counts[c]) components[c].forEach(this.dropStale);
        }
    }

    public clear(): void {
        this.actionInputs.clear();
        const components = this.componentInputs;
        for (let c = 0; c < components.length; c++) components[c].clear();
        this._tick = NO_STAGED_TICK;
        this._viewTick = NO_VIEW_TICK;
        this._ackedSnapshotTick = NO_STAGED_TICK;
    }

    public actionInputOf(ghostId: number): StagedActionInput | undefined {
        return this.actionInputs.get(ghostId);
    }

    public componentInputOf(componentIndex: number, ghostId: number): StagedComponentInput | undefined {
        return this.componentInputs[componentIndex]?.get(ghostId);
    }

    public actionInput(ghostId: number, held: Uint8Array, values: Uint8Array, actionCount: number): void {
        let entry = this.actionInputs.get(ghostId);
        if (entry === undefined) {
            entry = new StagedActionInput();
            this.actionInputs.set(ghostId, entry);
        }
        if (entry.version !== this.version) this.stagedActionInputCount++;
        entry.copyFrom(held, values, actionCount);
        entry.version = this.version;
    }

    public component(component: ReplicatedComponentLayout, ghostId: number, slots: Float64Array): void {
        const entries = this.componentInputs[component.index];
        let entry = entries.get(ghostId);
        if (entry === undefined) {
            entry = new StagedComponentInput(component.slotCount);
            entries.set(ghostId, entry);
        }
        if (entry.version !== this.version) this.stagedComponentCounts[component.index]++;
        entry.copyFrom(slots);
        entry.version = this.version;
    }

    private useLayout(layout: InputCommandLayout): void {
        this.layout = layout;
        this.actionInputs.clear();
        this.componentInputs = layout.components.map(() => new Map<number, StagedComponentInput>());
        this.stagedComponentCounts = new Int32Array(layout.components.length);
    }
}
