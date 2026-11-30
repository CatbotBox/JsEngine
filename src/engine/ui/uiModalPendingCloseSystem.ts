import {EntityCommandBuffer, System} from "../core";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {destroyModalsClosedBeforeSpawn} from "./uiModalClose";
import {UiPendingModalCloses} from "./uiPendingModalCloses";
import {UI_MODAL_PENDING_CLOSE_PRIORITY} from "./uiSystemPriorities";

export class UiModalPendingCloseSystem extends System {
    private readonly _buffer = new EntityCommandBuffer();
    private _pendingCloses!: UiPendingModalCloses;

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override priority(): number {
        return UI_MODAL_PENDING_CLOSE_PRIORITY;
    }

    protected onCreate() {
        this._pendingCloses = this.world.resources.getOrCreate(UiPendingModalCloses);
    }

    onUpdate() {
        const pending = this._pendingCloses.modals;
        if (pending.length > 0) destroyModalsClosedBeforeSpawn(this.world, pending, this._buffer);
    }
}
