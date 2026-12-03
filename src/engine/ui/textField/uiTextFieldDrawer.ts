import {EntityQuery} from "../../core";
import type {WorldSource} from "../../core/worldSource";
import type {UiContentBox} from "../node/uiContentBox";
import type {UiContentDrawer} from "../node/uiContentDrawers";
import type {UiDrawList} from "../node/uiDrawList";
import {UiRect} from "../node/uiRect";
import {COLUMN_METRICS} from "../text/textMetrics";
import {UiTextField} from "./uiTextField";
import {emitTextField} from "./uiTextFieldDraw";
import type {DrawnFieldState} from "./uiTextFieldDraw";
import {UiTextFieldState} from "./uiTextFieldState";
import {NOT_IN_TREE} from "../node/uiTreeIndex";
import type {UiTreeIndex} from "../node/uiTreeIndex";

const INCLUDE_DISABLED = true;

const FIELD_COMPONENTS = {field: UiTextField, fieldState: UiTextFieldState};

export class UiTextFieldDrawer implements UiContentDrawer {
    private readonly _query: EntityQuery<[typeof UiRect, typeof UiTextField, typeof UiTextFieldState]>;
    private readonly _fields: (Readonly<UiTextField> | undefined)[] = [];
    private readonly _states: (DrawnFieldState | undefined)[] = [];

    public constructor(source: WorldSource) {
        this._query = new EntityQuery(source, [UiRect, UiTextField, UiTextFieldState]);
    }

    public changedSince(stamp: number): boolean {
        return this._query.stream({read: FIELD_COMPONENTS}, {filterLastUpdated: stamp, includeDisabled: INCLUDE_DISABLED}).hasAny();
    }

    public gather(index: UiTreeIndex): void {
        const count = index.count;
        this._fields.length = count;
        this._fields.fill(undefined);
        this._states.length = count;
        this._states.fill(undefined);
        this._query.stream({read: FIELD_COMPONENTS}, {includeEntity: true}).consume(({entity, field, fieldState}) => {
            const node = index.indexOf(entity);
            if (node === NOT_IN_TREE) return;
            this._fields[node] = field;
            this._states[node] = fieldState;
        });
    }

    public hasContent(node: number): boolean {
        return this._fields[node] !== undefined;
    }

    public emit(list: UiDrawList, node: number, stateBits: number, content: UiContentBox): void {
        emitTextField(list, this._fields[node]!, this._states[node]!, stateBits, content, COLUMN_METRICS);
    }
}
