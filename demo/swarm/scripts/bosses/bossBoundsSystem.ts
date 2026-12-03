import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {SphereCollider} from "@jsengine/engine/physics";
import {LocalPosition} from "@jsengine/engine/translation";
import {Boss} from "./bossComponents";
import {SwarmArena} from "../arena/arena";
import {HiveQueenSystem} from "./hiveQueen";
import {JuggernautSystem} from "./juggernaut";
import {TwinLancerSystem} from "./twinLancers";
import {arenaLimitOf, clampedTo} from "./bossActions";
import {ExplosionChainSystem} from "./explosionChainSystem";

const BOUNDS_ROWS = {read: {collider: SphereCollider}, write: {position: LocalPosition}};

export class BossBoundsSystem extends System {
    private _bosses = this.createEntityQuery([Boss, LocalPosition, SphereCollider]);
    private _arena!: SwarmArena;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [HiveQueenSystem, JuggernautSystem, TwinLancerSystem, ExplosionChainSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmArena);
        this.requireAnyForUpdate(this._bosses);
    }

    onUpdate(): void {
        this._arena = this.world.resources.get(SwarmArena);
        this._bosses.stream(BOUNDS_ROWS).consume(({collider, position}) => {
            const arena = this._arena, radius = collider.radiusUnits;
            const x = clampedTo(position.x, arenaLimitOf(arena.halfWidthUnits, radius));
            const y = clampedTo(position.y, arenaLimitOf(arena.halfHeightUnits, radius));
            if (x === position.x && y === position.y) return Unchanged;
            position.x = x;
            position.y = y;
            return undefined;
        });
    }
}
