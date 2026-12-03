import {EntityQuery} from "../../core";
import type {WorldSource} from "../../core/worldSource";
import type {UiContentBox} from "../node/uiContentBox";
import type {UiContentDrawer} from "../node/uiContentDrawers";
import type {UiDrawList} from "../node/uiDrawList";
import {UiRect} from "../node/uiRect";
import {NOT_IN_TREE} from "../node/uiTreeIndex";
import type {UiTreeIndex} from "../node/uiTreeIndex";
import {UiTextField} from "../textField/uiTextField";
import type {ShownFieldState} from "../textField/uiTextFieldShown";
import {UiTextFieldState} from "../textField/uiTextFieldState";
import {UiTextArea} from "./uiTextArea";
import {emitTextArea} from "./uiTextAreaDraw";
import type {DrawnAreaScroll} from "./uiTextAreaDraw";
import {UiTextAreaState} from "./uiTextAreaState";

const INCLUDE_DISABLED = true;
const AREA_COMPONENTS = {field: UiTextField, fieldState: UiTextFieldState, areaState: UiTextAreaState};

export class UiTextAreaDrawer implements UiContentDrawer {
    private readonly _query: EntityQuery<[typeof UiRect, typeof UiTextArea, typeof UiTextField, typeof UiTextFieldState, typeof UiTextAreaState]>;
    private readonly _fields: (Readonly<UiTextField> | undefined)[] = [];
    private readonly _fieldStates: (ShownFieldState | undefined)[] = [];
    private readonly _scrolls: (DrawnAreaScroll | undefined)[] = [];
    private _fieldDrawer: UiContentDrawer | undefined;

    public constructor(source: WorldSource) {
        this._query = new EntityQuery(source, [UiRect, UiTextArea, UiTextField, UiTextFieldState, UiTextAreaState]);
    }

    public get fieldDrawer(): UiContentDrawer | undefined {
        return this._fieldDrawer;
    }

    public wrap(fieldDrawer: UiContentDrawer): void {
        this._fieldDrawer = fieldDrawer;
    }

    public changedSince(stamp: number): boolean {
        if (this._fieldDrawer?.changedSince(stamp) === true) return true;
        return this._query.stream({read: AREA_COMPONENTS}, {filterLastUpdated: stamp, includeDisabled: INCLUDE_DISABLED}).hasAny();
    }

    public gather(index: UiTreeIndex): void {
        this._fieldDrawer?.gather(index);
        const count = index.count;
        this._fields.length = count;
        this._fields.fill(undefined);
        this._fieldStates.length = count;
        this._fieldStates.fill(undefined);
        this._scrolls.length = count;
        this._scrolls.fill(undefined);
        this._query.stream({read: AREA_COMPONENTS}, {includeEntity: true}).consume(({entity, field, fieldState, areaState}) => {
            const node = index.indexOf(entity);
            if (node === NOT_IN_TREE) return;
            this._fields[node] = field;
            this._fieldStates[node] = fieldState;
            this._scrolls[node] = areaState;
        });
    }

    public hasContent(node: number): boolean {
        return this._fields[node] !== undefined || this._fieldDrawer?.hasContent(node) === true;
    }

    public emit(list: UiDrawList, node: number, stateBits: number, content: UiContentBox): void {
        const field = this._fields[node];
        if (field === undefined) this._fieldDrawer?.emit(list, node, stateBits, content);
        else emitTextArea(list, field, this._fieldStates[node]!, this._scrolls[node]!, stateBits, content);
    }
}
