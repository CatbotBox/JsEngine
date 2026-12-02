import type {Entity} from "@jsengine/engine/core";
import type {SceneJsonValue} from "@jsengine/engine/scene";
import type {EditorFieldValue} from "../../editorProtocol";
import type {DragPayload} from "../../model/editorWorkspace";
import {laterEdit, SEPARATE_STEPS, valuesEdit} from "./inspectorDrawer";
import type {DrawerEdit, DrawerEvent, InspectorDrawer} from "./inspectorDrawer";

export interface DrawerPart {
    readonly drawer: InspectorDrawer;

    slice(values: readonly EditorFieldValue[]): EditorFieldValue[];

    wrap(values: readonly EditorFieldValue[], after: readonly SceneJsonValue[]): SceneJsonValue[];
}

const NO_OWN_WIDGETS: readonly Entity[] = [];

export const WHOLE_VALUE_PART = {
    slice: (values: readonly EditorFieldValue[]): EditorFieldValue[] => [...values],
    wrap: (_values: readonly EditorFieldValue[], after: readonly SceneJsonValue[]): SceneJsonValue[] => [...after],
};

export class CompoundDrawer implements InspectorDrawer {
    private lastEdited: InspectorDrawer | undefined = undefined;

    public constructor(protected readonly parts: readonly DrawerPart[], protected readonly own: readonly Entity[] = NO_OWN_WIDGETS) {
    }

    public get widgets(): readonly Entity[] {
        return [...this.own, ...this.parts.flatMap(part => part.drawer.widgets)];
    }

    public get coalesces(): boolean {
        return this.lastEdited?.coalesces ?? SEPARATE_STEPS;
    }

    public show(values: readonly EditorFieldValue[]): boolean {
        let shown = this.showOwn(values);
        for (const part of this.parts) shown = part.drawer.show(part.slice(values)) && shown;
        return shown;
    }

    public editing(): boolean {
        return this.parts.some(part => part.drawer.editing());
    }

    public update(): void {
        for (const part of this.parts) part.drawer.update?.();
    }

    public gestureEnded(): void {
        for (const part of this.parts) part.drawer.gestureEnded?.();
    }

    public edited(target: Entity, event: DrawerEvent, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        this.lastEdited = undefined;
        const part = this.partOf(target);
        if (part === undefined) return this.editedOwn(target, event, values);
        return this.wrapped(part, part.drawer.edited(target, event, part.slice(values)), values);
    }

    public dropped(target: Entity, drag: DragPayload, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        this.lastEdited = undefined;
        const part = this.partOf(target);
        return part === undefined ? undefined : this.wrapped(part, part.drawer.dropped?.(target, drag, part.slice(values)), values);
    }

    protected showOwn(_values: readonly EditorFieldValue[]): boolean {
        return true;
    }

    protected editedOwn(_target: Entity, _event: DrawerEvent, _values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        return undefined;
    }

    private partOf(target: Entity): DrawerPart | undefined {
        return this.parts.find(part => part.drawer.widgets.includes(target));
    }

    private wrapped(part: DrawerPart, edit: DrawerEdit | undefined, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        if (edit === undefined || edit.kind === "invalid") return edit;
        if (edit.kind === "later") return laterEdit(edit.edit.then(settled => this.wrapped(part, settled, values)));
        this.lastEdited = part.drawer;
        const stored = edit.stored;
        const after = part.wrap(values, edit.after);
        return stored === undefined ? valuesEdit(after) : valuesEdit(after, storedValues => stored(part.slice(storedValues)));
    }
}
