import {Unchanged} from "@jsengine/engine/core";
import type {TextColor} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {UiText} from "@jsengine/engine/ui";
import {EditorAppDataAssetRowPart, EditorAppDataAssetsList} from "./dataAssetsComponents";
import {EditorAppDataAssetsPanel} from "./dataAssetsPanelState";
import type {DataAssetLine} from "./dataAssetsPanelState";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppLook} from "./editorAppLook";
import {EditorAppListRowSystem, showRowText} from "./listRowSystem";

const INCLUDE_DISABLED = true;
const NO_TEXT = "";
const NAME_PART = "name";
const PART_COMPONENTS = {read: {part: EditorAppDataAssetRowPart, parent: Parent}, write: {text: UiText}};
const EVERY_PART = {includeDisabled: INCLUDE_DISABLED};

interface PartLook {
    readonly text: string;
    readonly foreground: TextColor;
}

function partLookOf(look: EditorAppLook, line: DataAssetLine | undefined, part: string): PartLook {
    if (line === undefined) return {text: NO_TEXT, foreground: look.text};
    if (line.kind === "heading") return {text: part === NAME_PART ? line.text : NO_TEXT, foreground: line.unregistered ? look.warning : look.note};
    return part === NAME_PART ? {text: line.item.name, foreground: look.text} : {text: line.item.folder, foreground: look.note};
}

export class EditorAppDataAssetRowFillSystem extends EditorAppListRowSystem {
    private readonly _parts = this.createEntityQuery([EditorAppDataAssetRowPart, Parent, UiText]);

    protected onCreate(): void {
        this.requireAnyForUpdate(this._parts);
    }

    onUpdate(): void {
        const state = this.world.resources.getOrCreate(EditorAppDataAssetsPanel);
        if (!this.beginFillIfNeeded(this._parts.entityCountIncludingDisabled(), state.linesVersion)) return;
        const appLook = editorAppLookOf(this.world);
        this._parts.stream(PART_COMPONENTS, EVERY_PART).consume(({part, parent, text}) => {
            const index = this.rowIndexIn(EditorAppDataAssetsList, parent.entity);
            if (index === undefined) return Unchanged;
            const look = partLookOf(appLook, state.lines[index], part.part);
            return showRowText(text, look.text, look.foreground);
        });
    }
}
