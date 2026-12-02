import type {Entity} from "../../core";
import {ComponentLookup} from "../../core/componentLookup";
import type {WorldSource} from "../../core/worldSource";
import type {UiListLabelProvider} from "./uiListLabels";
import {isRowIndex} from "./uiRowIndex";
import {UiTreeView} from "./uiTreeView";
import {UiTreeViewState} from "./uiTreeViewState";

const NO_LABEL = "";
const READ_ONLY = true;

export class UiTreeViewLabels implements UiListLabelProvider {
    private readonly _views: ComponentLookup<UiTreeView>;
    private readonly _states: ComponentLookup<UiTreeViewState>;

    public constructor(source: WorldSource) {
        this._views = new ComponentLookup(source, UiTreeView);
        this._states = new ComponentLookup(source, UiTreeViewState);
    }

    public labelsRowsOf(list: Entity): boolean {
        return this._views.tryGetComponent(list, READ_ONLY) !== undefined && this._states.tryGetComponent(list, READ_ONLY)?.builtSource !== undefined;
    }

    public labelOf(list: Entity, index: number): string {
        const state = this._states.tryGetComponent(list, READ_ONLY);
        const source = state?.builtSource;
        if (state === undefined || source === undefined || !isRowIndex(index, state.rows.length)) return NO_LABEL;
        return source.labelOf(list, state.rows[index].key);
    }
}
