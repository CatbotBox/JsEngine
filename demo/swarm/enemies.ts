import {System} from "@jsengine/engine/core";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {PrefabSpawner} from "@jsengine/engine/scene";
import type {PrefabTemplate, SpawnedPrefab} from "@jsengine/engine/scene";
import {Velocity} from "@jsengine/engine/motion";
import type {Random} from "@jsengine/engine/math";
import {Dasher, DasherPhase, DeathPop, Enemy, Scatter, Spitter, Splitter, Weaver} from "./components";
import {spawnEffect} from "./effects";
import {ENEMY_BEHAVIOUR_PRIORITY, ENEMY_DEATH_PRIORITY} from "./frameOrder";
import {SwarmPhase, SwarmState} from "./resources";
import {
    commandBufferOf,
    POSITION_STRIDE,
    POSITION_X,
    POSITION_Y,
    randomOf,
    requirePrefab,
    simulationStepMs,
    WIDTH_UNITS_PER_SCREEN_UNIT_Y,
} from "./simulation";
import {MS_PER_SECOND, SwarmConfig} from "./config";

const FULL_TURN_RAD = 2 * Math.PI;
const BLINK_PHASES = 2;
const HOLD_DISTANCE = 0;
const DEFEATED_HIT_POINTS = 0;

export function desyncEnemy(spawned: SpawnedPrefab, template: PrefabTemplate, random: Random): void {
    if (template.rootComponentDefaults(Weaver) !== undefined) spawned.rootComponent(Weaver).phaseRad = random.next() * FULL_TURN_RAD;
    if (template.rootComponentDefaults(Dasher) !== undefined) {
        const dasher = spawned.rootComponent(Dasher);
        dasher.phaseRemainingMs = random.next() * dasher.driftMs;
    }
    if (template.rootComponentDefaults(Spitter) !== undefined) {
        const spitter = spawned.rootComponent(Spitter);
        spitter.cooldownMs = random.next() * spitter.fireIntervalMs;
    }
}

abstract class EnemyBehaviourSystem extends System {
    override priority(): number {
        return ENEMY_BEHAVIOUR_PRIORITY;
    }

    protected playingStateOrUndefined(): SwarmState | undefined {
        const state = this.world.resources.get(SwarmState);
        return state.phase === SwarmPhase.Playing ? state : undefined;
    }
}

export class DasherSystem extends EnemyBehaviourSystem {
    private _dashers = this.createEntityQuery([Dasher, Enemy, LocalPosition, Sprite]);

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._dashers);
    }

    onUpdate(): void {
        const state = this.playingStateOrUndefined();
        if (state === undefined) return;
        const stepMs = simulationStepMs(this.world), stepSeconds = stepMs / MS_PER_SECOND;
        const targetX = state.shipX, targetY = state.shipY * WIDTH_UNITS_PER_SCREEN_UNIT_Y;
        this._dashers.stream({read: {enemy: Enemy}, write: {dasher: Dasher, position: LocalPosition, sprite: Sprite}}).consumeSpans(({start, end, cols, stores}) => {
            const positions = cols.position!, dashers = stores.dasher!, enemies = stores.enemy!, sprites = stores.sprite!;
            for (let i = start; i < end; i++) {
                const dasher = dashers.get(i) as Dasher, sprite = sprites.get(i) as Sprite;
                const p = i * POSITION_STRIDE;
                const dx = targetX - positions[p + POSITION_X], dy = targetY - positions[p + POSITION_Y] * WIDTH_UNITS_PER_SCREEN_UNIT_Y;
                const distance = Math.hypot(dx, dy);
                dasher.phaseRemainingMs -= stepMs;
                switch (dasher.phase) {
                    case DasherPhase.Drifting: {
                        if (distance > HOLD_DISTANCE) {
                            const step = Math.min((enemies.get(i) as Enemy).speedUnitsPerSecond * stepSeconds, distance) / distance;
                            positions[p + POSITION_X] += dx * step;
                            positions[p + POSITION_Y] += dy * step / WIDTH_UNITS_PER_SCREEN_UNIT_Y;
                        }
                        if (dasher.phaseRemainingMs > 0) break;
                        dasher.phase = DasherPhase.WindingUp;
                        dasher.phaseRemainingMs = dasher.windUpMs;
                        dasher.restTint = sprite.tint;
                        dasher.lungeX = distance > HOLD_DISTANCE ? dx / distance : HOLD_DISTANCE;
                        dasher.lungeY = distance > HOLD_DISTANCE ? dy / distance : HOLD_DISTANCE;
                        break;
                    }
                    case DasherPhase.WindingUp: {
                        const flashOn = Math.floor(dasher.phaseRemainingMs / dasher.flashIntervalMs) % BLINK_PHASES === 0;
                        sprite.tint = flashOn ? dasher.windUpTint : dasher.restTint;
                        if (dasher.phaseRemainingMs > 0) break;
                        dasher.phase = DasherPhase.Lunging;
                        dasher.phaseRemainingMs = dasher.lungeMs;
                        sprite.tint = dasher.restTint;
                        break;
                    }
                    case DasherPhase.Lunging: {
                        const step = dasher.lungeSpeedUnitsPerSecond * stepSeconds;
                        positions[p + POSITION_X] += dasher.lungeX * step;
                        positions[p + POSITION_Y] += dasher.lungeY * step / WIDTH_UNITS_PER_SCREEN_UNIT_Y;
                        if (dasher.phaseRemainingMs > 0) break;
                        dasher.phase = DasherPhase.Drifting;
                        dasher.phaseRemainingMs = dasher.driftMs;
                        break;
                    }
                }
            }
        });
    }
}

export class WeaverSystem extends EnemyBehaviourSystem {
    private _weavers = this.createEntityQuery([Weaver, Enemy, LocalPosition]);

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._weavers);
    }

    onUpdate(): void {
        const state = this.playingStateOrUndefined();
        if (state === undefined) return;
        const stepSeconds = simulationStepMs(this.world) / MS_PER_SECOND;
        const targetX = state.shipX, targetY = state.shipY * WIDTH_UNITS_PER_SCREEN_UNIT_Y;
        this._weavers.stream({read: {enemy: Enemy}, write: {weaver: Weaver, position: LocalPosition}}).consumeSpans(({start, end, cols, stores}) => {
            const positions = cols.position!, weavers = stores.weaver!, enemies = stores.enemy!;
            for (let i = start; i < end; i++) {
                const weaver = weavers.get(i) as Weaver;
                const p = i * POSITION_STRIDE;
                const dx = targetX - positions[p + POSITION_X], dy = targetY - positions[p + POSITION_Y] * WIDTH_UNITS_PER_SCREEN_UNIT_Y;
                const distance = Math.hypot(dx, dy);
                if (distance <= HOLD_DISTANCE) continue;
                weaver.phaseRad = (weaver.phaseRad + FULL_TURN_RAD * weaver.weaveFrequencyHz * stepSeconds) % FULL_TURN_RAD;
                const ux = dx / distance, uy = dy / distance;
                const forward = Math.min((enemies.get(i) as Enemy).speedUnitsPerSecond * stepSeconds, distance);
                const sideways = Math.sin(weaver.phaseRad) * weaver.weaveSpeedUnitsPerSecond * stepSeconds;
                positions[p + POSITION_X] += ux * forward - uy * sideways;
                positions[p + POSITION_Y] += (uy * forward + ux * sideways) / WIDTH_UNITS_PER_SCREEN_UNIT_Y;
            }
        });
    }
}

export class SpitterSystem extends EnemyBehaviourSystem {
    private _spitters = this.createEntityQuery([Spitter, Enemy, LocalPosition]);

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._spitters);
    }

    onUpdate(): void {
        const state = this.playingStateOrUndefined();
        if (state === undefined) return;
        const stepMs = simulationStepMs(this.world), stepSeconds = stepMs / MS_PER_SECOND;
        const targetX = state.shipX, targetY = state.shipY * WIDTH_UNITS_PER_SCREEN_UNIT_Y;
        const buffer = commandBufferOf(this.world), spawner = this.world.resources.get(PrefabSpawner);
        this._spitters.stream({read: {enemy: Enemy}, write: {spitter: Spitter, position: LocalPosition}}).consumeSpans(({start, end, cols, stores}) => {
            const positions = cols.position!, spitters = stores.spitter!, enemies = stores.enemy!;
            for (let i = start; i < end; i++) {
                const spitter = spitters.get(i) as Spitter;
                const p = i * POSITION_STRIDE;
                const x = positions[p + POSITION_X], y = positions[p + POSITION_Y] * WIDTH_UNITS_PER_SCREEN_UNIT_Y;
                const dx = targetX - x, dy = targetY - y;
                const distance = Math.hypot(dx, dy);
                if (distance <= HOLD_DISTANCE) continue;
                const ux = dx / distance, uy = dy / distance;
                const error = distance - spitter.preferredDistanceUnits;
                const radial = Math.abs(error) <= spitter.distanceToleranceUnits ? HOLD_DISTANCE : Math.sign(error);
                const step = (enemies.get(i) as Enemy).speedUnitsPerSecond * stepSeconds;
                const orbit = spitter.orbitSpeedFraction * step;
                positions[p + POSITION_X] += ux * radial * step - uy * orbit;
                positions[p + POSITION_Y] += (uy * radial * step + ux * orbit) / WIDTH_UNITS_PER_SCREEN_UNIT_Y;
                spitter.cooldownMs -= stepMs;
                if (spitter.cooldownMs > 0) continue;
                spitter.cooldownMs += spitter.fireIntervalMs;
                const shot = spawner.spawn(buffer, requirePrefab(spitter.projectile, "Spitter.projectile"));
                const velocity = shot.rootComponent(Velocity);
                velocity.xUnitsPerSecond = ux * spitter.projectileSpeedUnitsPerSecond;
                velocity.yUnitsPerSecond = uy * spitter.projectileSpeedUnitsPerSecond / WIDTH_UNITS_PER_SCREEN_UNIT_Y;
                const position = shot.rootComponent(LocalPosition);
                position.x = x;
                position.y = y / WIDTH_UNITS_PER_SCREEN_UNIT_Y;
            }
        });
    }
}

export class ScatterSystem extends EnemyBehaviourSystem {
    private _scattering = this.createEntityQuery([Scatter, LocalPosition]);

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._scattering);
    }

    onUpdate(): void {
        if (this.playingStateOrUndefined() === undefined) return;
        const stepMs = simulationStepMs(this.world), stepSeconds = stepMs / MS_PER_SECOND;
        const buffer = commandBufferOf(this.world);
        this._scattering.stream({write: {scatter: Scatter, position: LocalPosition}}).consumeSpans(({start, end, cols, stores, entities}) => {
            const positions = cols.position!, scatters = stores.scatter!;
            for (let i = start; i < end; i++) {
                const scatter = scatters.get(i) as Scatter;
                const p = i * POSITION_STRIDE;
                positions[p + POSITION_X] += scatter.xUnitsPerSecond * stepSeconds;
                positions[p + POSITION_Y] += scatter.yUnitsPerSecond * stepSeconds / WIDTH_UNITS_PER_SCREEN_UNIT_Y;
                scatter.remainingMs -= stepMs;
                if (scatter.remainingMs <= 0) buffer.removeComponent(entities[i], Scatter);
            }
        });
    }
}

export class SplitterSystem extends System {
    private _splitters = this.createEntityQuery([Splitter, Enemy, LocalPosition]);

    override priority(): number {
        return ENEMY_DEATH_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._splitters);
    }

    onUpdate(): void {
        const buffer = commandBufferOf(this.world), spawner = this.world.resources.get(PrefabSpawner);
        this._splitters.stream({read: {splitter: Splitter, enemy: Enemy, position: LocalPosition}}).consumeSpans(({start, end, cols, stores}) => {
            const positions = cols.position!, splitters = stores.splitter!, enemies = stores.enemy!;
            for (let i = start; i < end; i++) {
                if ((enemies.get(i) as Enemy).hitPoints > DEFEATED_HIT_POINTS) continue;
                const splitter = splitters.get(i) as Splitter;
                const p = i * POSITION_STRIDE;
                const prefab = requirePrefab(splitter.spawn, "Splitter.spawn");
                const firstAngle = randomOf(this.world).next() * FULL_TURN_RAD;
                for (let child = 0; child < splitter.spawnCount; child++) {
                    const angle = firstAngle + child * FULL_TURN_RAD / splitter.spawnCount;
                    const spawned = spawner.spawn(buffer, prefab);
                    const position = spawned.rootComponent(LocalPosition);
                    position.x = positions[p + POSITION_X];
                    position.y = positions[p + POSITION_Y];
                    const scatter = new Scatter();
                    scatter.xUnitsPerSecond = Math.cos(angle) * splitter.scatterSpeedUnitsPerSecond;
                    scatter.yUnitsPerSecond = Math.sin(angle) * splitter.scatterSpeedUnitsPerSecond;
                    scatter.remainingMs = splitter.scatterMs;
                    buffer.addComponent(spawned.root, scatter);
                }
            }
        });
    }
}

export class DeathPopSystem extends System {
    private _popping = this.createEntityQuery([DeathPop, Enemy, LocalPosition]);

    override priority(): number {
        return ENEMY_DEATH_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._popping);
    }

    onUpdate(): void {
        const buffer = commandBufferOf(this.world);
        this._popping.stream({read: {enemy: Enemy, position: LocalPosition}}).consumeSpans(({start, end, cols, stores}) => {
            const positions = cols.position!, enemies = stores.enemy!;
            for (let i = start; i < end; i++) {
                if ((enemies.get(i) as Enemy).hitPoints > DEFEATED_HIT_POINTS) continue;
                const p = i * POSITION_STRIDE;
                spawnEffect(buffer, this.world, "enemyPop", positions[p + POSITION_X], positions[p + POSITION_Y]);
            }
        });
    }
}
