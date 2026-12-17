import type {BlueprintDocument} from "../../../engine/blueprints/blueprintDocument";
import type {BlueprintReport, BlueprintReportRequest} from "../../project/blueprintReportApi";
import {errorText} from "../errorText";
import {UndoStack} from "../undoStack";
import type {BlueprintEditorHost} from "./blueprintFileAccess";
import type {BlueprintEdit, BlueprintState} from "./blueprintGraphJson";
import type {BlueprintGraphLayout} from "./blueprintLayout";
import type {BlueprintTextMeasure} from "./blueprintNodeWidths";
import {BlueprintReportFeed} from "./blueprintReportFeed";
import {NO_BLUEPRINT_SELECTION, prunedSelection} from "./blueprintSelection";
import type {BlueprintSelection} from "./blueprintSelection";
import {BlueprintStateCommand, detachedUndoContext} from "./blueprintStateCommand";
import type {BlueprintStateTarget} from "./blueprintStateCommand";
import {BlueprintStateMemos} from "./blueprintStateMemos";

export class BlueprintGraphEditing implements BlueprintStateTarget {
    public readonly undo = new UndoStack(detachedUndoContext());
    protected readonly feed: BlueprintReportFeed;
    protected readonly memos: BlueprintStateMemos;
    protected shownState: BlueprintState | undefined;
    protected disposed = false;
    private readonly listeners = new Set<() => void>();
    private shownSelection = NO_BLUEPRINT_SELECTION;

    public constructor(public readonly path: string, protected readonly host: BlueprintEditorHost) {
        this.memos = new BlueprintStateMemos(path);
        this.feed = new BlueprintReportFeed(host.reporter, host.scheduler, () => this.reportRequest(), () => this.changed());
    }

    public get state(): BlueprintState | undefined {
        return this.shownState;
    }

    public get document(): BlueprintDocument | undefined {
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
        const state = this.shownState;
        this.shownSelection = state === undefined ? NO_BLUEPRINT_SELECTION : prunedSelection(selection, state);
        this.changed();
    }

    public apply(label: string, edit: BlueprintEdit, coalesceKeyOrUndefined?: string): boolean {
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
        this.undo.push(new BlueprintStateCommand(label, this, before, after), coalesceKeyOrUndefined);
        this.restore(after);
        return true;
    }

    public endGesture(coalesceKey: string): void {
        this.undo.closeCoalescing(coalesceKey);
    }

    public restore(state: BlueprintState): void {
        if (this.disposed) return;
        this.adopt(state);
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
        this.shownSelection = prunedSelection(this.shownSelection, state);
        this.changed();
    }

    protected changed(): void {
        for (const listener of [...this.listeners]) listener();
    }

    private reportRequest(): BlueprintReportRequest | undefined {
        const text = this.text;
        return text === undefined ? undefined : {path: this.path, text};
    }
}
