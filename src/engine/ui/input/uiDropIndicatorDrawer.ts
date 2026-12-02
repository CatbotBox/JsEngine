import {EntityQuery, NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";
import {ComponentLookup} from "../../core/componentLookup";
import type {WorldSource} from "../../core/worldSource";
import {TextColor} from "../../rendering/textColor";
import {UI_DROP_ZONES} from "../tree/hierarchyDrop";
import type {UiDropZone} from "../tree/hierarchyDrop";
import type {UiContentBox} from "../node/uiContentBox";
import type {UiContentDrawer} from "../node/uiContentDrawers";
import {UI_DRAG_PHASES, UiDragDrop} from "./uiDragDrop";
import {UiDropTarget} from "./uiDropTarget";
import type {UiDragPhase} from "./uiDragDrop";
import type {UiDrawList} from "../node/uiDrawList";
import {UiList} from "../list/uiList";
import {UiListRow} from "../list/uiListRow";
import {listRowCountOf} from "../list/uiListRows";
import {NO_ROW_INDEX} from "../list/uiRowIndex";
import {UiScaleSnapping} from "../node/uiScaleSnapping";
import {UiText} from "../node/uiText";
import {NOT_IN_TREE} from "../node/uiTreeIndex";
import type {UiTreeIndex} from "../node/uiTreeIndex";
import {builtInUiTreeTheme, UiTreeTheme} from "../list/uiTreeTheme";

export const DROP_LINE_THICKNESS_UNITS = 0.125;

const ONE_DEVICE_UNIT = 1;
const NO_LEADING_COLUMNS = 0;
const NO_ROWS = 0;
const LAST_ROW_OFFSET = 1;
const INCLUDE_DISABLED = true;
const READ_ONLY = true;
const ROW_COMPONENTS = {read: {row: UiListRow}};
const SHOWN_ROWS = {includeEntity: true as const};

export class UiDropIndicatorDrawer implements UiContentDrawer {
    private readonly _rows: EntityQuery<[typeof UiListRow]>;
    private readonly _lists: ComponentLookup<UiList>;
    private readonly _texts: ComponentLookup<UiText>;
    private readonly _targets: ComponentLookup<UiDropTarget>;
    private readonly _changedRows = {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: 0};
    private _node = NOT_IN_TREE;
    private _zone: UiDropZone = UI_DROP_ZONES.onto;
    private _leadingColumns = NO_LEADING_COLUMNS;
    private _thickness = DROP_LINE_THICKNESS_UNITS;
    private _color: TextColor = TextColor.DEFAULT;
    private _drawnPhase: UiDragPhase = UI_DRAG_PHASES.idle;
    private _drawnTarget: Entity = NULL_ENTITY;
    private _drawnIndex = NO_ROW_INDEX;
    private _drawnZone: UiDropZone = UI_DROP_ZONES.onto;
    private _drawnAccepted = false;
    private _drawnTheme: Readonly<UiTreeTheme> | undefined;
    private _drawnOntoColor: TextColor = TextColor.DEFAULT;
    private _drawnLineColor: TextColor = TextColor.DEFAULT;

    public constructor(private readonly _source: WorldSource) {
        this._rows = new EntityQuery(_source, [UiListRow]);
        this._lists = new ComponentLookup(_source, UiList);
        this._texts = new ComponentLookup(_source, UiText);
        this._targets = new ComponentLookup(_source, UiDropTarget);
    }

    public changedSince(stamp: number): boolean {
        const session = this.session();
        const theme = this.theme();
        const sessionMoved = session.phase !== this._drawnPhase || session.target !== this._drawnTarget || session.targetIndex !== this._drawnIndex
            || session.zone !== this._drawnZone || session.accepted !== this._drawnAccepted;
        const themeChanged = theme !== this._drawnTheme || theme.dropOntoBackground !== this._drawnOntoColor || theme.dropLineColor !== this._drawnLineColor;
        if (sessionMoved || themeChanged) return true;
        if (!this.indicates(session)) return false;
        this._changedRows.filterLastUpdated = stamp;
        return this._rows.stream(ROW_COMPONENTS, this._changedRows).hasAny();
    }

    public gather(index: UiTreeIndex): void {
        const session = this.session();
        const theme = this.theme();
        this.remember(session, theme);
        this._node = NOT_IN_TREE;
        if (!this.indicates(session) || !this._source.world.entityManager.exists(session.target)) return;
        const placed = this.placeOn(session);
        if (placed === NULL_ENTITY) return;
        const node = index.indexOf(placed);
        if (node === NOT_IN_TREE) return;
        const deviceUnitsPerUnitY = this._source.world.resources.getOrCreate(UiScaleSnapping).deviceUnitsPerUiUnitY(index.rootScaleOf(node));
        this._node = node;
        this._thickness = Math.max(DROP_LINE_THICKNESS_UNITS, ONE_DEVICE_UNIT / deviceUnitsPerUnitY);
        this._color = this._zone === UI_DROP_ZONES.onto ? theme.dropOntoBackground : theme.dropLineColor;
    }

    public hasContent(node: number): boolean {
        return node === this._node;
    }

    public emit(list: UiDrawList, _node: number, _stateBits: number, content: UiContentBox): void {
        const left = content.left + this._leadingColumns;
        const width = Math.max(0, content.width - this._leadingColumns);
        switch (this._zone) {
            case "onto":
                list.fillRect(left, content.top, width, content.height, this._color);
                return;
            case "before":
                list.fillRect(left, content.top, width, this._thickness, this._color);
                return;
            case "after":
                list.fillRect(left, content.top + content.height - this._thickness, width, this._thickness, this._color);
                return;
        }
    }

    private placeOn(session: Readonly<UiDragDrop>): Entity {
        this._zone = session.zone;
        this._leadingColumns = NO_LEADING_COLUMNS;
        const target = session.target;
        const list = this._lists.tryGetComponent(target, READ_ONLY);
        if (list === undefined) return target;
        const rowCount = listRowCountOf(list);
        if (session.targetIndex !== NO_ROW_INDEX) {
            const row = this.rowShowing(target, session.targetIndex);
            this._leadingColumns = row === NULL_ENTITY ? NO_LEADING_COLUMNS : this._texts.tryGetComponent(row, READ_ONLY)?.leadingColumns ?? NO_LEADING_COLUMNS;
            return row;
        }
        if (session.zone === UI_DROP_ZONES.onto || rowCount === NO_ROWS) {
            this._zone = UI_DROP_ZONES.onto;
            return target;
        }
        this._zone = UI_DROP_ZONES.after;
        return this.rowShowing(target, rowCount - LAST_ROW_OFFSET);
    }

    private rowShowing(list: Entity, index: number): Entity {
        let found: Entity = NULL_ENTITY;
        this._rows.stream(ROW_COMPONENTS, SHOWN_ROWS).consume(({entity, row}) => {
            if (row.list === list && row.index === index) found = entity;
        });
        return found;
    }

    private indicates(session: Readonly<UiDragDrop>): boolean {
        return session.phase === UI_DRAG_PHASES.dragging && session.accepted && session.target !== NULL_ENTITY && this._targets.tryGetComponent(session.target, READ_ONLY)?.indicator !== false;
    }

    private remember(session: Readonly<UiDragDrop>, theme: Readonly<UiTreeTheme>): void {
        this._drawnPhase = session.phase;
        this._drawnTarget = session.target;
        this._drawnIndex = session.targetIndex;
        this._drawnZone = session.zone;
        this._drawnAccepted = session.accepted;
        this._drawnTheme = theme;
        this._drawnOntoColor = theme.dropOntoBackground;
        this._drawnLineColor = theme.dropLineColor;
    }

    private session(): Readonly<UiDragDrop> {
        return this._source.world.resources.getOrCreate(UiDragDrop);
    }

    private theme(): Readonly<UiTreeTheme> {
        return this._source.world.resources.tryGet(UiTreeTheme) ?? builtInUiTreeTheme();
    }
}
