import {commandBufferOf} from "@jsengine/engine/core";
import {LocalPosition} from "@jsengine/engine/translation";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {Velocity} from "@jsengine/engine/motion";
import {Enemy} from "./enemyComponents";
import {Spitter} from "./enemyKindComponents";
import {SwarmConfig, SwarmState} from "../../generated/resources";
import {presentsEffects, SWARM_CONFIG_FILE} from "../session";
import {playEnemyShotSounds} from "../audio/sounds";
import {EnemyBehaviourSystem} from "./enemyBehaviourSystem";

const POSITION_STRIDE = LocalPosition.f32Width;
const POSITION_X = 0;
const POSITION_Y = 1;
const HOLD_DISTANCE = 0;
const NO_SHOTS = 0;
const SPITTER_PROJECTILE_FIELD = "Spitter.projectile";
const SPITTER_ROWS = {read: {enemy: Enemy}, write: {spitter: Spitter, position: LocalPosition}};

export class SpitterSystem extends EnemyBehaviourSystem {
    private _spitters = this.createEntityQuery([Spitter, Enemy, LocalPosition]);
    private _shots = NO_SHOTS;

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._spitters);
    }

    onUpdate(): void {
        if (!this.startUpdate()) return;
        const targets = this._targets, stepMs = this._stepMs, stepSeconds = this._stepSeconds;
        const buffer = commandBufferOf(this.world), spawner = this.world.resources.get(PrefabSpawner);
        this._shots = NO_SHOTS;
        this._spitters.stream(SPITTER_ROWS).consumeSpans(({start, end, cols, stores}) => {
            const positions = cols.position!, spitters = stores.spitter!, enemies = stores.enemy!;
            for (let i = start; i < end; i++) {
                const spitter = spitters.get(i) as Spitter;
                const p = i * POSITION_STRIDE;
                const x = positions[p + POSITION_X], y = positions[p + POSITION_Y];
                const ship = targets.nearestTo(x, y);
                const dx = targets.xAt(ship) - x, dy = targets.yAt(ship) - y;
                const distance = Math.hypot(dx, dy);
                if (distance <= HOLD_DISTANCE) continue;
                const ux = dx / distance, uy = dy / distance;
                const error = distance - spitter.preferredDistanceUnits;
                const radial = Math.abs(error) <= spitter.distanceToleranceUnits ? HOLD_DISTANCE : Math.sign(error);
                const step = (enemies.get(i) as Enemy).speedUnitsPerSecond * stepSeconds;
                const orbit = spitter.orbitSpeedFraction * step;
                positions[p + POSITION_X] += ux * radial * step - uy * orbit;
                positions[p + POSITION_Y] += uy * radial * step + ux * orbit;
                spitter.cooldownMs -= stepMs;
                if (spitter.cooldownMs > 0) continue;
                spitter.cooldownMs += spitter.fireIntervalMs;
                const shot = spawner.spawn(buffer, requirePrefab(spitter.projectile, SPITTER_PROJECTILE_FIELD, SWARM_CONFIG_FILE));
                const velocity = shot.rootComponent(Velocity);
                velocity.xUnitsPerSecond = ux * spitter.projectileSpeedUnitsPerSecond;
                velocity.yUnitsPerSecond = uy * spitter.projectileSpeedUnitsPerSecond;
                const position = shot.rootComponent(LocalPosition);
                position.x = x;
                position.y = y;
                this._shots++;
            }
        });
        if (presentsEffects(this.world)) playEnemyShotSounds(this.world, this._shots);
    }
}
