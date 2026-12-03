import {BeforeTranslationSystemGroup, commandBufferOf, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {Ghost} from "@jsengine/engine/network";
import {Ship} from "./shipComponents";
import {isNetworked} from "../session";
import {EnemyLookSystem} from "../fx/enemyLookSystem";
import {ShipEventEffectsSystem} from "../fx/shipEventEffectsSystem";
import {ShipLookSystem} from "./shipLookSystem";

export class SceneShipRemovalSystem extends System {
    private _sceneShips = this.createEntityQuery([Ship], [Ghost]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShipLookSystem, EnemyLookSystem, ShipEventEffectsSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._sceneShips);
    }

    onUpdate(): void {
        if (isNetworked(this.world)) commandBufferOf(this.world).destroyQuery(this._sceneShips);
    }
}
