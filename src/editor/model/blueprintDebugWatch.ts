import type {Entity} from "../../engine/core";
import type {BlueprintDebugSession} from "./blueprintDebugSession";

export type BlueprintTraceTarget = "firstOwner" | "selected";

export interface WatchedBlueprint {
    readonly path: string;
    readonly graph: string;
}

const NO_BREAKPOINTS: ReadonlySet<string> = new Set();
const DEFAULT_TARGET: BlueprintTraceTarget = "firstOwner";
const FIRST_OWNER = null;

export class BlueprintDebugWatch {
    private shown: WatchedBlueprint | undefined;
    private readonly breakpoints = new Map<string, ReadonlySet<string>>();
    private readonly targets = new Map<string, BlueprintTraceTarget>();

    public constructor(public readonly session: BlueprintDebugSession) {
    }

    public get watched(): WatchedBlueprint | undefined {
        return this.shown;
    }

    public show(shownOrNone: WatchedBlueprint | undefined): Promise<void> {
        const before = this.shown;
        if (before?.path === shownOrNone?.path && before?.graph === shownOrNone?.graph) return this.session.settled();
        this.shown = shownOrNone;
        const unwatched = before === undefined ? this.session.settled() : this.session.unwatch(before.graph);
        return shownOrNone === undefined ? unwatched : this.session.setBreakpoints(shownOrNone.graph, this.breakpointsOf(shownOrNone.path));
    }

    public hasBreakpoint(path: string, nodeId: string): boolean {
        return (this.breakpoints.get(path) ?? NO_BREAKPOINTS).has(nodeId);
    }

    public breakpointsOf(path: string): readonly string[] {
        return [...this.breakpoints.get(path) ?? NO_BREAKPOINTS];
    }

    public toggleBreakpoints(path: string, nodeIds: readonly string[]): Promise<void> {
        if (nodeIds.length === 0) return this.session.settled();
        const kept = new Set(this.breakpoints.get(path) ?? NO_BREAKPOINTS);
        const adding = nodeIds.some(nodeId => !kept.has(nodeId));
        for (const nodeId of nodeIds) {
            if (adding) kept.add(nodeId);
            else kept.delete(nodeId);
        }
        this.breakpoints.set(path, kept);
        const shown = this.shown;
        return shown?.path === path ? this.session.setBreakpoints(shown.graph, [...kept]) : this.session.settled();
    }

    public targetOf(path: string): BlueprintTraceTarget {
        return this.targets.get(path) ?? DEFAULT_TARGET;
    }

    public setTarget(path: string, target: BlueprintTraceTarget): Promise<void> {
        this.targets.set(path, target);
        const shown = this.shown;
        const toFirstOwner = target === "firstOwner" && shown?.path === path && this.session.debugEntityOf(shown.graph) !== FIRST_OWNER;
        return toFirstOwner ? this.session.setDebugEntity(shown.graph, FIRST_OWNER) : this.session.settled();
    }

    public followSelection(selectedOwnerOrNone: Entity | undefined): Promise<void> {
        const shown = this.shown;
        const follows = shown !== undefined && selectedOwnerOrNone !== undefined && this.targetOf(shown.path) === "selected";
        return follows && this.session.debugEntityOf(shown.graph) !== selectedOwnerOrNone ? this.session.setDebugEntity(shown.graph, selectedOwnerOrNone) : this.session.settled();
    }

    public clear(): Promise<void> {
        const cleared = this.show(undefined);
        this.breakpoints.clear();
        this.targets.clear();
        return cleared;
    }
}
