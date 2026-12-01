import {System} from "../core";
import {ComponentLookup} from "../core/componentLookup";
import {UiInputSystemGroup} from "./uiInputSystemGroup";
import {UiInteractable} from "./uiInteractable";
import {UiSplit} from "./uiSplit";
import {UiSplitState} from "./uiSplitState";
import {UI_SPLIT_HANDLE_SYNC_PRIORITY} from "./uiSystemPriorities";

const READ_ONLY = true;
const INCLUDE_DISABLED = true;
const SPLIT_COMPONENTS = {read: {interactable: UiInteractable, state: UiSplitState}};

export class UiSplitHandleSyncSystem extends System {
    private readonly _splits = this.createEntityQuery([UiSplit, UiInteractable, UiSplitState]);
    private readonly _changedSplits = {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: 0};
    private readonly _handleInteractables = new ComponentLookup(this, UiInteractable);

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override priority(): number {
        return UI_SPLIT_HANDLE_SYNC_PRIORITY;
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._splits);
    }

    onUpdate() {
        this._changedSplits.filterLastUpdated = this.lastUpdateStamp;
        this._splits.stream(SPLIT_COMPONENTS, this._changedSplits).consume(({interactable, state}) => {
            const disabled = interactable.disabled, handles = state.handles;
            for (let gap = 0; gap < handles.length; gap++) {
                const handle = this._handleInteractables.tryGetComponent(handles[gap], READ_ONLY);
                if (handle === undefined || handle.disabled === disabled) continue;
                this.entityManager.getComponent<UiInteractable>(handles[gap], UiInteractable)!.disabled = disabled;
            }
        });
    }
}
