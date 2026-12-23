import {Unchanged} from "@jsengine/engine/core";
import type {TextColor} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {UiText} from "@jsengine/engine/ui";
import type {UndoHistoryRow} from "../../model/undoHistoryRows";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppLook} from "./editorAppLook";
import {EditorAppHistory, EditorAppHistoryRowLabel} from "./historyComponents";
import {EditorAppHistoryPanel} from "./historyPanel";
import {EditorAppListRowSystem, showRowText} from "./listRowSystem";

const INCLUDE_DISABLED = true;
const NO_LABEL = "";
const LABEL_COMPONENTS = {read: {label: EditorAppHistoryRowLabel, parent: Parent}, write: {text: UiText}};
const EVERY_LABEL = {includeDisabled: INCLUDE_DISABLED};

function colorOf(look: EditorAppLook, row: UndoHistoryRow | undefined): TextColor {
    return row?.state === "undone" ? look.note : look.text;
}

export class EditorAppHistoryRowFillSystem extends EditorAppListRowSystem {
    private readonly _labels = this.createEntityQuery([EditorAppHistoryRowLabel, Parent, UiText]);

    protected onCreate(): void {
        this.requireAnyForUpdate(this._labels);
    }

    onUpdate(): void {
        const panel = this.world.resources.getOrCreate(EditorAppHistoryPanel);
        if (!this.beginFillIfNeeded(this._labels.entityCountIncludingDisabled(), panel.rowsVersion)) return;
        const look = editorAppLookOf(this.world);
        this._labels.stream(LABEL_COMPONENTS, EVERY_LABEL).consume(({parent, text}) => {
            const index = this.rowIndexIn(EditorAppHistory, parent.entity);
            if (index === undefined) return Unchanged;
            const shown = panel.rows[index];
            return showRowText(text, shown?.label ?? NO_LABEL, colorOf(look, shown));
        });
    }
}
