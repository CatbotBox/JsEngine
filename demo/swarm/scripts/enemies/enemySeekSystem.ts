import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {LocalPosition} from "@jsengine/engine/translation";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {Enemy, Scatter, SteersItself} from "./enemyComponents";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/resources";
import {simulationStepMs} from "../session";
import {SceneShipRemovalSystem} from "../player/sceneShipRemovalSystem";
import {ShipTargets, ShipTargetsSystem} from "../player/shipTargets";
import {WaveSystem} from "../waves/waveSystem";

const POSITION_STRIDE = LocalPosition.f32Width;
const POSITION_X = 0;
const POSITION_Y = 1;

export class EnemySeekSystem extends System {
    private _enemies = this.createEntityQuery([Enemy, LocalPosition], [SteersItself, Scatter]);

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SceneShipRemovalSystem, ShipTargetsSystem, WaveSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._enemies);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState);
        if (state.phase !== SwarmPhase.Playing) return;
        const targets = this.world.resources.getOrCreate(ShipTargets);
        if (targets.count === 0) return;
        const stopDistance = this.world.resources.get(SwarmConfig).waves.seekStopDistanceUnits;
        const stepSeconds = simulationStepMs(this.world) / MS_PER_SECOND;
        this._enemies.stream({read: {enemy: Enemy}, write: {position: LocalPosition}}).consumeSpans(({start, end, cols, stores}) => {
            const positions = cols.position!, enemies = stores.enemy!;
            for (let i = start; i < end; i++) {
                const enemy = enemies.get(i) as Enemy;
                const p = i * POSITION_STRIDE;
                const target = targets.nearestTo(positions[p + POSITION_X], positions[p + POSITION_Y]);
                const dx = targets.xAt(target) - positions[p + POSITION_X];
                const dy = targets.yAt(target) - positions[p + POSITION_Y];
                const distance = Math.sqrt(dx * dx + dy * dy);
                if (distance <= stopDistance) continue;
                const scale = Math.min(enemy.speedUnitsPerSecond * stepSeconds, distance) / distance;
                const stepX = dx * scale, stepY = dy * scale;
                positions[p + POSITION_X] += stepX * enemy.steerCos - stepY * enemy.steerSin;
                positions[p + POSITION_Y] += stepX * enemy.steerSin + stepY * enemy.steerCos;
            }
        });
    }
}
