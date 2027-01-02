import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import {TouchControls} from "@jsengine/engine/input";
import {TanksPhase, TanksState} from "../generated/resources";

export class TouchLeversSystem extends System {
    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(TouchControls);
        this.requireResourceForUpdate(TanksState);
    }

    public onUpdate(): void {
        const {resources} = this.world;
        resources.get(TouchControls).leftStick = resources.get(TanksState).phase !== TanksPhase.Title;
    }
}
