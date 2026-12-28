import {BeforeTranslationSystemGroup, commandBufferOf, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {NetworkId, PredictedSimulationGroup} from "@jsengine/engine/network";
import {OfflineEntity, Shell} from "./components";
import {isServerHost, isSolo} from "./session";

export class OfflineCleanupSystem extends System {
    private _offline = this.createEntityQuery([OfflineEntity]);
    private _offlineShells = this.createEntityQuery([Shell], [NetworkId]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._offline);
        this.requireAnyForUpdate(this._offlineShells);
    }

    onUpdate(): void {
        if (isSolo(this.world)) return;
        const buffer = commandBufferOf(this.world);
        buffer.destroyQuery(this._offline);
        if (!isServerHost(this.world)) buffer.destroyQuery(this._offlineShells);
    }
}
