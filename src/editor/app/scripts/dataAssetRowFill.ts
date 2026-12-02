import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup, TextColor} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {NO_ROW_INDEX, UiListLookSystem, UiListRow, UiText, UiTreeRowSystem} from "@jsengine/engine/ui";
import {NOTE_COLOR} from "./dialogTree";
import {EditorAppDataAssetRowPart, EditorAppDataAssetsList} from "./dataAssetsComponents";
import {EditorAppDataAssetsPanel} from "./dataAssetsPanelState";
import type {DataAssetLine} from "./dataAssetsPanelState";

const INCLUDE_DISABLED = true;
const NEVER_FILLED = -1;
const NO_TEXT = "";
const NAME_PART = "name";
const UNREGISTERED_COLOR = TextColor.YELLOW;
const PART_COMPONENTS = {read: {part: EditorAppDataAssetRowPart, parent: Parent}, write: {text: UiText}};
const EVERY_PART = {includeDisabled: INCLUDE_DISABLED};
const ROW_COMPONENTS = {read: {row: UiListRow}};

interface PartLook {
    readonly text: string;
    readonly foreground: TextColor;
}

function partLookOf(line: DataAssetLine | undefined, part: string): PartLook {
    if (line === undefined) return {text: NO_TEXT, foreground: TextColor.DEFAULT};
    if (line.kind === "heading") return {text: part === NAME_PART ? line.text : NO_TEXT, foreground: line.unregistered ? UNREGISTERED_COLOR : NOTE_COLOR};
    return part === NAME_PART ? {text: line.item.name, foreground: TextColor.DEFAULT} : {text: line.item.folder, foreground: NOTE_COLOR};
}

export class EditorAppDataAssetRowFillSystem extends System {
    private readonly _parts = this.createEntityQuery([EditorAppDataAssetRowPart, Parent, UiText]);
    private readonly _rows = this.createEntityQuery([UiListRow]);
    private readonly _movedRows = {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: 0};
    private _filledVersion = NEVER_FILLED;
    private _filledPartCount = NEVER_FILLED;

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTreeRowSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiListLookSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._parts);
    }

    onUpdate(): void {
        const state = this.world.resources.getOrCreate(EditorAppDataAssetsPanel);
        this._movedRows.filterLastUpdated = this.lastUpdateStamp;
        const rowsMoved = this._rows.stream(ROW_COMPONENTS, this._movedRows).hasAny();
        const partCount = this._parts.entityCountIncludingDisabled();
        if (!rowsMoved && state.linesVersion === this._filledVersion && partCount === this._filledPartCount) return;
        this._filledVersion = state.linesVersion;
        this._filledPartCount = partCount;
        const entityManager = this.entityManager;
        this._parts.stream(PART_COMPONENTS, EVERY_PART).consume(({part, parent, text}) => {
            const row = entityManager.exists(parent.entity) ? entityManager.getComponent<UiListRow>(parent.entity, UiListRow) : undefined;
            if (row === undefined || !entityManager.exists(row.list) || !entityManager.hasComponent(row.list, EditorAppDataAssetsList)) return Unchanged;
            const look = partLookOf(row.index === NO_ROW_INDEX ? undefined : state.lines[row.index], part.part);
            if (text.text === look.text && text.foreground === look.foreground) return Unchanged;
            text.text = look.text;
            text.foreground = look.foreground;
            return undefined;
        });
    }
}
