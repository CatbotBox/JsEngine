import {BeforeTranslationSystemGroup, commandBufferOf, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {OfflineEntity} from "./components";
import {isSolo} from "./session";

export class OfflineCleanupSystem extends System {
    private _offline = this.createEntityQuery([OfflineEntity]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._offline);
    }

    onUpdate(): void {
        if (!isSolo(this.world)) commandBufferOf(this.world).destroyQuery(this._offline);
    }
}
