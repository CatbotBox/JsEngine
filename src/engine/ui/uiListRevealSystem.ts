import {System} from "../core";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {UiList} from "./uiList";
import {UiListState} from "./uiListState";
import {UiListSystem} from "./uiListSystem";
import {NO_ROW_INDEX} from "./uiRowIndex";
import {UI_LIST_REVEAL_PRIORITY} from "./uiSystemPriorities";

const INCLUDE_DISABLED = true;
const LIST_STATES = {read: {state: UiListState}};
const EVERY_LIST = {includeDisabled: INCLUDE_DISABLED};

export class UiListRevealSystem extends System {
    private readonly _lists = this.createEntityQuery([UiList, UiListState]);
    private _listSystem!: UiListSystem;

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override priority(): number {
        return UI_LIST_REVEAL_PRIORITY;
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._lists);
        this._listSystem = this.world.getOrCreateSystem(UiListSystem);
    }

    onUpdate() {
        let revealPending = false;
        this._lists.stream(LIST_STATES, EVERY_LIST).forEach(({state}) => {
            if (state.revealRow !== NO_ROW_INDEX) revealPending = true;
        });
        if (revealPending) this._listSystem.updateLists();
    }
}
