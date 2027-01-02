import {EntityQuery} from "../../core";
import type {WorldSource} from "../../core/worldSource";
import type {UiContentBox} from "../node/uiContentBox";
import type {UiContentDrawer} from "../node/uiContentDrawers";
import type {UiDrawList} from "../node/uiDrawList";
import {UiRect} from "../node/uiRect";
import {NOT_IN_TREE} from "../node/uiTreeIndex";
import type {UiTreeIndex} from "../node/uiTreeIndex";
import {UiTextField} from "../textField/uiTextField";
import {UiTextFieldState} from "../textField/uiTextFieldState";
import {CodeEditing} from "./codeEditing";
import {UiCodeArea} from "./uiCodeArea";
import {emitCodeArea} from "./uiCodeAreaDraw";
import {UiCodeAreaState} from "./uiCodeAreaState";

interface DrawnArea {
    readonly area: Readonly<UiCodeArea>;
    readonly field: Readonly<UiTextField>;
    readonly editing: CodeEditing;
    readonly state: UiCodeAreaState;
}

const INCLUDE_DISABLED = true;
const AREA_COMPONENTS = {area: UiCodeArea, field: UiTextField, fieldState: UiTextFieldState, state: UiCodeAreaState};

export class UiCodeAreaDrawer implements UiContentDrawer {
    public inner: UiContentDrawer | undefined;
    private readonly _query: EntityQuery<[typeof UiRect, typeof UiCodeArea, typeof UiTextField, typeof UiTextFieldState, typeof UiCodeAreaState]>;
    private readonly _areas = new Map<number, DrawnArea>();

    public constructor(source: WorldSource) {
        this._query = new EntityQuery(source, [UiRect, UiCodeArea, UiTextField, UiTextFieldState, UiCodeAreaState]);
    }

    public changedSince(stamp: number): boolean {
        return this.inner?.changedSince(stamp) === true || this._query.stream({read: AREA_COMPONENTS}, {filterLastUpdated: stamp, includeDisabled: INCLUDE_DISABLED}).hasAny();
    }

    public gather(index: UiTreeIndex): void {
        this.inner?.gather(index);
        this._areas.clear();
        this._query.stream({read: AREA_COMPONENTS}, {includeEntity: true}).consume(({entity, area, field, fieldState, state}) => {
            const node = index.indexOf(entity), {editing} = fieldState;
            if (node !== NOT_IN_TREE && editing instanceof CodeEditing) this._areas.set(node, {area, field, editing, state: state as UiCodeAreaState});
        });
    }

    public hasContent(node: number): boolean {
        return this._areas.has(node) || this.inner?.hasContent(node) === true;
    }

    public emit(list: UiDrawList, node: number, stateBits: number, content: UiContentBox): void {
        const drawn = this._areas.get(node);
        if (drawn === undefined) this.inner?.emit(list, node, stateBits, content);
        else emitCodeArea(list, drawn.area, drawn.field, drawn.editing, drawn.state, stateBits, content);
    }
}
