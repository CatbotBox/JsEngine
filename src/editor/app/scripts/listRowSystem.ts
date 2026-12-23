import {System, Unchanged} from "@jsengine/engine/core";
import type {Component, ComponentCtor, Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import type {TextColor} from "@jsengine/engine/rendering";
import {UiListLookSystem, UiListRow, UiTreeRowSystem} from "@jsengine/engine/ui";
import type {UiText} from "@jsengine/engine/ui";

const INCLUDE_DISABLED = true;
const NEVER_FILLED = -1;
const ROW_COMPONENTS = {read: {row: UiListRow}};

export function showRowText(text: UiText, shown: string, foreground: TextColor): typeof Unchanged | undefined {
    if (text.text === shown && text.foreground === foreground) return Unchanged;
    text.text = shown;
    text.foreground = foreground;
    return undefined;
}

export abstract class EditorAppListRowSystem extends System {
    protected readonly _rows = this.createEntityQuery([UiListRow]);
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

    protected rowsMoved(): boolean {
        this._movedRows.filterLastUpdated = this.lastUpdateStamp;
        return this._rows.stream(ROW_COMPONENTS, this._movedRows).hasAny();
    }

    protected beginFillIfNeeded(partCount: number, version: number): boolean {
        if (!this.rowsMoved() && version === this._filledVersion && partCount === this._filledPartCount) return false;
        this._filledVersion = version;
        this._filledPartCount = partCount;
        return true;
    }

    protected rowIndexIn(list: ComponentCtor<Component>, row: Entity): number | undefined {
        const entityManager = this.entityManager;
        const component = entityManager.exists(row) ? entityManager.getComponent<UiListRow>(row, UiListRow) : undefined;
        return component !== undefined && entityManager.exists(component.list) && entityManager.hasComponent(component.list, list) ? component.index : undefined;
    }
}
