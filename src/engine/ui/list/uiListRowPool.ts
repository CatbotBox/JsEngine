import {NULL_ENTITY} from "../../core";
import type {Entity, EntityManager} from "../../core";
import type {PrefabAsset} from "../../scene/prefabAsset";
import type {SceneDocument} from "../../scene/sceneDocument";
import {NO_COLUMN_WIDTH, SINGLE_LIST_COLUMN} from "./uiListColumns";
import {pooledRowIndex} from "./uiListRows";
import {NO_LIST_ROWS} from "./uiListSelection";
import {NO_ROW_INDEX} from "./uiRowIndex";

export const NO_ROW_HEIGHT = 0;

export class UiListRowPool {
    public readonly rows: Entity[] = [];
    public readonly slotOf = new Map<Entity, number>();
    public spacer: Entity = NULL_ENTITY;
    public spacerHeight = NO_ROW_HEIGHT;
    public prefab: PrefabAsset | undefined = undefined;
    public document: SceneDocument | undefined = undefined;
    public pooled = 0;
    public first = 0;
    public rowHeight = NO_ROW_HEIGHT;
    public columns = SINGLE_LIST_COLUMN;
    public columnWidth = NO_COLUMN_WIDTH;
    public selected: readonly number[] = NO_LIST_ROWS;
    public checkedSelected: readonly number[] | undefined = undefined;
    public cursor = NO_ROW_INDEX;
    public focused = false;
    public placing = false;
    public placedRows = 0;
    public restyling = false;
    private _placedLive = 0;
    private _placedFirst = 0;
    private _placedRowHeight = NO_ROW_HEIGHT;
    private _placedColumns = SINGLE_LIST_COLUMN;
    private _placedColumnWidth = NO_COLUMN_WIDTH;
    private _placedSelected: readonly number[] = NO_LIST_ROWS;
    private _placedCursor = NO_ROW_INDEX;
    private _placedFocused = false;

    public get placedLive(): number {
        return this._placedLive;
    }

    public arrange(columns: number, columnWidth: number): void {
        this.columns = columns;
        this.columnWidth = columnWidth;
    }

    public target(pooled: number, first: number, rowHeight: number, selected: readonly number[], cursor: number, focused: boolean): void {
        this.pooled = pooled;
        this.first = first;
        this.rowHeight = rowHeight;
        this.selected = selected;
        this.cursor = cursor;
        this.focused = focused;
        const rearranged = this.columns !== this._placedColumns || this.columnWidth !== this._placedColumnWidth;
        this.restyling = rearranged || rowHeight !== this._placedRowHeight || selected !== this._placedSelected || cursor !== this._placedCursor || focused !== this._placedFocused;
        this.placing = this.restyling || first !== this._placedFirst || pooled !== this._placedLive;
    }

    public commit(): void {
        this._placedLive = this.pooled;
        this._placedFirst = this.first;
        this._placedRowHeight = this.rowHeight;
        this._placedColumns = this.columns;
        this._placedColumnWidth = this.columnWidth;
        this._placedSelected = this.selected;
        this._placedCursor = this.cursor;
        this._placedFocused = this.focused;
        this.placing = false;
        this.restyling = false;
    }

    public indexAt(slot: number): number {
        return slot < this.pooled ? pooledRowIndex(slot, this.first, this.pooled) : NO_ROW_INDEX;
    }

    public add(row: Entity): void {
        this.slotOf.set(row, this.rows.length);
        this.rows.push(row);
        this._placedRowHeight = NO_ROW_HEIGHT;
    }

    public truncate(kept: number): void {
        for (let slot = kept; slot < this.rows.length; slot++) this.slotOf.delete(this.rows[slot]);
        this.rows.length = kept;
        this._placedLive = Math.min(this._placedLive, kept);
    }

    public clear(): void {
        this.rows.length = 0;
        this.slotOf.clear();
        this._placedLive = 0;
        this._placedRowHeight = NO_ROW_HEIGHT;
    }

    public dropDestroyed(entityManager: EntityManager): void {
        if (!entityManager.exists(this.spacer)) this.spacer = NULL_ENTITY;
        const rows = this.rows;
        let kept = 0, keptLive = 0;
        for (let slot = 0; slot < rows.length; slot++) {
            if (!entityManager.exists(rows[slot])) continue;
            if (slot < this._placedLive) keptLive++;
            rows[kept++] = rows[slot];
        }
        if (kept === rows.length) return;
        rows.length = kept;
        this.slotOf.clear();
        for (let slot = 0; slot < kept; slot++) this.slotOf.set(rows[slot], slot);
        this._placedLive = keptLive;
        this._placedRowHeight = NO_ROW_HEIGHT;
    }
}
