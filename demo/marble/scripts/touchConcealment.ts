import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {TouchControls} from "@jsengine/engine/input";
import {MarblePhase, MarbleState} from "../generated/resources";

export class MarbleTouchConcealmentSystem extends System {
    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleState);
        this.requireResourceForUpdate(TouchControls);
    }

    onUpdate(): void {
        const state = this.world.resources.get(MarbleState), controls = this.world.resources.get(TouchControls);
        const inPlay = state.phase === MarblePhase.Playing || state.phase === MarblePhase.Loading;
        if (inPlay && !state.paused && !state.settingsOpen) controls.reveal();
        else controls.conceal();
    }
}
