import type {Entity} from "@jsengine/engine/core";
import type {EditorFieldValue} from "../../editorProtocol";
import type {DragPayload} from "../../model/editorWorkspace";
import {FieldValueEdits, gestureKey, NOT_TYPING, showsStoredValues} from "../../model/fieldValueEdits";
import type {FieldCommitOutcome, FieldValueCommit} from "../../model/fieldValueEdits";
import {NO_EDIT} from "./inspectorDrawer";
import type {DrawerEdit, DrawerEvent, InspectorDrawer} from "./inspectorDrawer";

export interface FieldBindingHost {
    endGesture(coalesceKey: string): void;

    reportInvalid(message: string): void;
}

const GESTURE_PREFIX = "inspector";

export class InspectorFieldBinding {
    private readonly edits: FieldValueEdits;
    private gesture: string | undefined;
    private stale = true;
    private disposed = false;
    private commitsInFlight = 0;
    private readonly endedGestures: string[] = [];

    public constructor(public readonly label: string, public readonly drawer: InspectorDrawer, values: readonly EditorFieldValue[], commit: FieldValueCommit, private readonly host: FieldBindingHost) {
        this.edits = new FieldValueEdits(commit);
        this.edits.values = values;
    }

    public get values(): readonly EditorFieldValue[] {
        return this.edits.values;
    }

    public get gestureOpen(): boolean {
        return this.gesture !== undefined;
    }

    public show(values: readonly EditorFieldValue[]): void {
        this.stale = !this.edits.show(values, this.drawer.editing()) || !this.drawer.show(values);
    }

    public refresh(): void {
        this.drawer.update?.();
        if (!this.stale && this.gesture === undefined) return;
        const editing = this.drawer.editing();
        if (this.stale && !editing) this.stale = !this.drawer.show(this.edits.values);
        if (this.gesture !== undefined && !editing) this.endGesture(this.gesture);
    }

    public edited(target: Entity, event: DrawerEvent): Promise<void> {
        return this.apply(values => this.drawer.edited(target, event, values));
    }

    public dropped(target: Entity, drag: DragPayload): Promise<void> {
        return this.apply(values => this.drawer.dropped?.(target, drag, values));
    }

    public acceptsDrop(target: Entity, drag: DragPayload): boolean {
        return this.drawer.dropped?.(target, drag, this.edits.values) !== NO_EDIT;
    }

    private async apply(produce: (values: readonly EditorFieldValue[]) => DrawerEdit | undefined): Promise<void> {
        if (this.disposed) return;
        let edit = produce(this.edits.values);
        while (edit?.kind === "later") edit = await edit.edit;
        if (edit === undefined || this.disposed) return;
        if (edit.kind === "invalid") {
            this.host.reportInvalid(`${this.label}: ${edit.reason}`);
            this.render(this.edits.values);
            return;
        }
        const coalesceKey = this.drawer.coalesces ? this.gesture ??= gestureKey(GESTURE_PREFIX) : undefined;
        const outcome = await this.committed(this.edits.commit(edit.after, coalesceKey, NOT_TYPING));
        if (outcome.kind !== "stored") {
            this.render(this.edits.values);
            return;
        }
        edit.stored?.(outcome.values);
        if (showsStoredValues(this.drawer.editing(), coalesceKey, NOT_TYPING)) this.render(outcome.values);
    }

    public dispose(): void {
        this.disposed = true;
        if (this.gesture !== undefined) this.endGesture(this.gesture);
    }

    private async committed(commit: Promise<FieldCommitOutcome>): Promise<FieldCommitOutcome> {
        this.commitsInFlight++;
        try {
            return await commit;
        } finally {
            this.commitsInFlight--;
            if (this.commitsInFlight === 0) for (const coalesceKey of this.endedGestures.splice(0)) this.host.endGesture(coalesceKey);
        }
    }

    private render(values: readonly EditorFieldValue[]): void {
        if (!this.disposed) this.stale = !this.drawer.show(values);
    }

    private endGesture(coalesceKey: string): void {
        this.gesture = undefined;
        this.drawer.gestureEnded?.();
        if (this.commitsInFlight === 0) this.host.endGesture(coalesceKey);
        else this.endedGestures.push(coalesceKey);
    }
}
