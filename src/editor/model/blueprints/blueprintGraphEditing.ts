import type {BlueprintDocument} from "../../../engine/blueprints/blueprintDocument";
import type {BlueprintReport, BlueprintReportRequest} from "../../project/blueprintReportApi";
import {UndoStack} from "../undoStack";
import type {BlueprintEditorHost} from "./blueprintFileAccess";
import type {BlueprintEdit, BlueprintState} from "./blueprintGraphJson";
import type {BlueprintGraphLayout} from "./blueprintLayout";
import type {BlueprintTextMeasure} from "./blueprintNodeWidths";
import {BlueprintReportFeed} from "./blueprintReportFeed";
import {NO_BLUEPRINT_SELECTION, prunedSelection} from "./blueprintSelection";
import type {BlueprintSelection} from "./blueprintSelection";
import {EVENT_GRAPH, existingGraph, swappedWithEventGraph} from "./blueprintShownGraph";
import type {BlueprintGraphName, BlueprintSnapshot} from "./blueprintShownGraph";
import {BlueprintStateCommand, detachedUndoContext} from "./blueprintStateCommand";
import type {BlueprintStateTarget} from "./blueprintStateCommand";
import {BlueprintStateMemos} from "./blueprintStateMemos";
import {errorText} from "../../../engine/debugging/errorText";

export class BlueprintGraphEditing implements BlueprintStateTarget {
    public readonly undo = new UndoStack(detachedUndoContext());
    protected readonly feed: BlueprintReportFeed;
    protected readonly memos: BlueprintStateMemos;
    protected shownState: BlueprintState | undefined;
    protected disposed = false;
    private readonly listeners = new Set<() => void>();
    private shownSelection = NO_BLUEPRINT_SELECTION;
    private shownGraph: BlueprintGraphName = EVENT_GRAPH;
    private projection: BlueprintSnapshot & {readonly file: BlueprintState} | undefined;

    public constructor(public readonly path: string, protected readonly host: BlueprintEditorHost) {
        this.memos = new BlueprintStateMemos(path);
        this.feed = new BlueprintReportFeed(host.reporter, host.scheduler, () => this.reportRequest(), () => this.changed());
    }

    public get graph(): BlueprintGraphName {
        return this.shownGraph;
    }

    public get fileState(): BlueprintState | undefined {
        return this.shownState;
    }

    public get state(): BlueprintState | undefined {
        const file = this.shownState;
        return file === undefined ? undefined : this.projected(file, this.shownGraph);
    }

    public get document(): BlueprintDocument | undefined {
        const state = this.state;
        return state === undefined ? undefined : this.memos.documentOf(state);
    }

    public get fileDocument(): BlueprintDocument | undefined {
        return this.shownState === undefined ? undefined : this.memos.documentOf(this.shownState);
    }

    public get layout(): BlueprintGraphLayout | undefined {
        const document = this.document;
        return document === undefined ? undefined : this.memos.layoutOf(document, this.feed.report, this.host.textMeasure());
    }

    public get textMeasure(): BlueprintTextMeasure {
        return this.host.textMeasure();
    }

    public get text(): string | undefined {
        return this.shownState === undefined ? undefined : this.memos.textOf(this.shownState);
    }

    public get report(): BlueprintReport | undefined {
        return this.feed.report;
    }

    public get reportError(): string | undefined {
        return this.feed.error;
    }

    public get reportWaiting(): boolean {
        return this.feed.waiting;
    }

    public get selection(): BlueprintSelection {
        return this.shownSelection;
    }

    public select(selection: BlueprintSelection): void {
        const state = this.state;
        this.shownSelection = state === undefined ? NO_BLUEPRINT_SELECTION : prunedSelection(selection, state);
        this.changed();
    }

    public showGraph(graph: BlueprintGraphName): void {
        const file = this.shownState, shown = file === undefined ? EVENT_GRAPH : existingGraph(file, graph);
        if (shown === this.shownGraph) return;
        this.shownGraph = shown;
        this.shownSelection = NO_BLUEPRINT_SELECTION;
        this.changed();
    }

    public apply(label: string, edit: BlueprintEdit, coalesceKeyOrUndefined?: string): boolean {
        const graph = this.shownGraph;
        return this.applyToFile(label, file => {
            const shown = this.projected(file, graph), edited = edit(shown);
            return edited === shown ? file : swappedWithEventGraph(edited, graph);
        }, graph, coalesceKeyOrUndefined);
    }

    public applyToFile(label: string, edit: BlueprintEdit, graphAfter: BlueprintGraphName, coalesceKeyOrUndefined?: string): boolean {
        const before = this.shownState;
        if (before === undefined || this.disposed) return false;
        let after: BlueprintState;
        try {
            after = edit(before);
            this.memos.documentOf(after);
        } catch (error) {
            this.host.notice("warn", `${label} was not applied to ${this.path}: ${errorText(error)}`);
            return false;
        }
        if (after === before || this.memos.textOf(after) === this.memos.textOf(before)) return false;
        const undone = {state: before, graph: this.shownGraph}, done = {state: after, graph: existingGraph(after, graphAfter)};
        this.undo.push(new BlueprintStateCommand(label, this, undone, done), coalesceKeyOrUndefined);
        this.restore(done);
        return true;
    }

    public endGesture(coalesceKey: string): void {
        this.undo.closeCoalescing(coalesceKey);
    }

    public restore(snapshot: BlueprintSnapshot): void {
        if (this.disposed) return;
        if (snapshot.graph !== this.shownGraph) this.shownSelection = NO_BLUEPRINT_SELECTION;
        this.shownGraph = existingGraph(snapshot.state, snapshot.graph);
        this.adopt(snapshot.state);
        this.feed.requestSoon();
    }

    public afterNextReport(callback: (report: BlueprintReport) => void): void {
        this.feed.afterNextReport(callback);
    }

    public onChange(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    public dispose(): void {
        this.disposed = true;
        this.feed.dispose();
        this.listeners.clear();
        this.undo.clear();
    }

    protected adopt(state: BlueprintState): void {
        this.shownState = state;
        this.shownGraph = existingGraph(state, this.shownGraph);
        this.shownSelection = prunedSelection(this.shownSelection, this.projected(state, this.shownGraph));
        this.changed();
    }

    private projected(file: BlueprintState, graph: BlueprintGraphName): BlueprintState {
        const kept = this.projection;
        if (kept !== undefined && kept.file === file && kept.graph === graph) return kept.state;
        const state = swappedWithEventGraph(file, graph);
        this.projection = {file, graph, state};
        return state;
    }

    protected changed(): void {
        for (const listener of [...this.listeners]) listener();
    }

    private reportRequest(): BlueprintReportRequest | undefined {
        const text = this.text;
        return text === undefined ? undefined : {path: this.path, text};
    }
}
