import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, SystemCtor, World} from "@jsengine/engine/core";
import {NetworkClient} from "@jsengine/engine/network";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset, PrefabTemplate, SpawnedPrefab} from "@jsengine/engine/scene";
import {Velocity} from "@jsengine/engine/motion";
import {FULL_TURN_RAD, MS_PER_SECOND, seededRandomOf} from "@jsengine/engine/math";
import type {Random} from "@jsengine/engine/math";
import {Dasher, DasherPhase, Enemy, EnemyShot, Scatter, Spitter, Splitter, Weaver} from "../components";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/config";
import {isConnectedClient, presentsEffects, simulationStepMs, SWARM_CONFIG_FILE} from "../session";
import {playEnemyShotSounds} from "../audio/sounds";
import {ShipTargets, ShipTargetsSystem} from "../player/shipTargets";
import {EnemySeekSystem} from "../waves/waves";
import {difficultyOf, scaledHitPoints} from "../flow/runOptions";

const POSITION_STRIDE = LocalPosition.f32Width;
const POSITION_X = 0;
const POSITION_Y = 1;
const BLINK_PHASES = 2;
const HOLD_DISTANCE = 0;
const NO_SHOTS = 0;
const SPLITTER_SPAWN_FIELD = "Splitter.spawn";
const SPITTER_PROJECTILE_FIELD = "Spitter.projectile";
const DASHER_ROWS = {read: {enemy: Enemy}, write: {dasher: Dasher, position: LocalPosition}};
const DASHER_LOOK_ROWS = {write: {dasher: Dasher, sprite: Sprite}};
const WEAVER_ROWS = {read: {enemy: Enemy}, write: {weaver: Weaver, position: LocalPosition}};
const SPITTER_ROWS = {read: {enemy: Enemy}, write: {spitter: Spitter, position: LocalPosition}};
const SCATTER_ROWS = {write: {scatter: Scatter, position: LocalPosition}};
const SHOT_ROWS = {write: {shot: EnemyShot}};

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

export function spawnScatteredAt(buffer: EntityCommandBuffer, world: World, prefab: PrefabAsset, x: number, y: number, angleRad: number, speedUnitsPerSecond: number, scatterMs: number): void {
    const spawned = world.resources.get(PrefabSpawner).spawn(buffer, prefab);
    const enemy = spawned.rootComponent(Enemy);
    enemy.hitPoints = scaledHitPoints(enemy.hitPoints, difficultyOf(world).enemyHitPointsMultiplier);
    const position = spawned.rootComponent(LocalPosition);
    position.x = x;
    position.y = y;
    const scatter = new Scatter();
    scatter.xUnitsPerSecond = Math.cos(angleRad) * speedUnitsPerSecond;
    scatter.yUnitsPerSecond = Math.sin(angleRad) * speedUnitsPerSecond;
    scatter.remainingMs = scatterMs;
    buffer.addComponent(spawned.root, scatter);
}

export function splitIfSplitter(buffer: EntityCommandBuffer, world: World, entity: Entity, x: number, y: number): void {
    const splitter = world.entityManager.getComponent<Splitter>(entity, Splitter);
    if (splitter === undefined) return;
    const prefab = requirePrefab(splitter.spawn, SPLITTER_SPAWN_FIELD, SWARM_CONFIG_FILE);
    const firstAngle = seededRandomOf(world, world.resources.get(SwarmConfig).randomSeed).next() * FULL_TURN_RAD;
    for (let child = 0; child < splitter.spawnCount; child++) {
        const angle = firstAngle + child * FULL_TURN_RAD / splitter.spawnCount;
        spawnScatteredAt(buffer, world, prefab, x, y, angle, splitter.scatterSpeedUnitsPerSecond, splitter.scatterMs);
    }
}

abstract class EnemyBehaviourSystem extends System {
    protected _targets!: ShipTargets;
    protected _stepMs = 0;
    protected _stepSeconds = 0;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShipTargetsSystem, EnemySeekSystem];
    }

    protected startUpdate(): boolean {
        if (this.world.resources.get(SwarmState).phase !== SwarmPhase.Playing) return false;
        this._targets = this.world.resources.getOrCreate(ShipTargets);
        if (this._targets.count === 0) return false;
        this._stepMs = simulationStepMs(this.world);
        this._stepSeconds = this._stepMs / MS_PER_SECOND;
        return true;
    }
}

export class DasherSystem extends EnemyBehaviourSystem {
    private _dashers = this.createEntityQuery([Dasher, Enemy, LocalPosition]);

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._dashers);
    }

    onUpdate(): void {
        if (!this.startUpdate()) return;
        const targets = this._targets, stepMs = this._stepMs, stepSeconds = this._stepSeconds;
        this._dashers.stream(DASHER_ROWS).consumeSpans(({start, end, cols, stores}) => {
            const positions = cols.position!, dashers = stores.dasher!, enemies = stores.enemy!;
            for (let i = start; i < end; i++) {
                const dasher = dashers.get(i) as Dasher;
                const p = i * POSITION_STRIDE;
                const x = positions[p + POSITION_X], y = positions[p + POSITION_Y];
                const ship = targets.nearestTo(x, y);
                const dx = targets.xAt(ship) - x, dy = targets.yAt(ship) - y;
                const distance = Math.hypot(dx, dy);
                dasher.phaseRemainingMs -= stepMs;
                switch (dasher.phase) {
                    case DasherPhase.Drifting: {
                        if (distance > HOLD_DISTANCE) {
                            const step = Math.min((enemies.get(i) as Enemy).speedUnitsPerSecond * stepSeconds, distance) / distance;
                            positions[p + POSITION_X] += dx * step;
                            positions[p + POSITION_Y] += dy * step;
                        }
                        if (dasher.phaseRemainingMs > 0) break;
                        dasher.phase = DasherPhase.WindingUp;
                        dasher.phaseRemainingMs = dasher.windUpMs;
                        dasher.lungeX = distance > HOLD_DISTANCE ? dx / distance : HOLD_DISTANCE;
                        dasher.lungeY = distance > HOLD_DISTANCE ? dy / distance : HOLD_DISTANCE;
                        break;
                    }
                    case DasherPhase.WindingUp: {
                        if (dasher.phaseRemainingMs > 0) break;
                        dasher.phase = DasherPhase.Lunging;
                        dasher.phaseRemainingMs = dasher.lungeMs;
                        break;
                    }
                    case DasherPhase.Lunging: {
                        const step = dasher.lungeSpeedUnitsPerSecond * stepSeconds;
                        positions[p + POSITION_X] += dasher.lungeX * step;
                        positions[p + POSITION_Y] += dasher.lungeY * step;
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

export class DasherLookSystem extends System {
    private _dashers = this.createEntityQuery([Dasher, Sprite]);
    private _stepMs = 0;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [DasherSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._dashers);
    }

    onUpdate(): void {
        if (!presentsEffects(this.world)) return;
        this._stepMs = simulationStepMs(this.world);
        this._dashers.stream(DASHER_LOOK_ROWS).consume(({dasher, sprite}) => {
            const windingUp = dasher.phase === DasherPhase.WindingUp;
            const leftWindUp = !windingUp && dasher.shownPhase === DasherPhase.WindingUp;
            if (dasher.phase !== dasher.shownPhase) {
                if (windingUp) {
                    dasher.restTint = sprite.tint;
                    dasher.windUpElapsedMs = 0;
                }
                if (leftWindUp) sprite.tint = dasher.restTint;
                dasher.shownPhase = dasher.phase;
            }
            if (!windingUp) return leftWindUp ? undefined : Unchanged;
            dasher.windUpElapsedMs += this._stepMs;
            const flashOn = Math.floor(dasher.windUpElapsedMs / dasher.flashIntervalMs) % BLINK_PHASES === 0;
            const tint = flashOn ? dasher.windUpTint : dasher.restTint;
            if (sprite.tint !== tint) sprite.tint = tint;
            return undefined;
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
        if (!this.startUpdate()) return;
        const targets = this._targets, stepSeconds = this._stepSeconds;
        this._weavers.stream(WEAVER_ROWS).consumeSpans(({start, end, cols, stores}) => {
            const positions = cols.position!, weavers = stores.weaver!, enemies = stores.enemy!;
            for (let i = start; i < end; i++) {
                const weaver = weavers.get(i) as Weaver;
                const p = i * POSITION_STRIDE;
                const x = positions[p + POSITION_X], y = positions[p + POSITION_Y];
                const ship = targets.nearestTo(x, y);
                const dx = targets.xAt(ship) - x, dy = targets.yAt(ship) - y;
                const distance = Math.hypot(dx, dy);
                if (distance <= HOLD_DISTANCE) continue;
                weaver.phaseRad = (weaver.phaseRad + FULL_TURN_RAD * weaver.weaveFrequencyHz * stepSeconds) % FULL_TURN_RAD;
                const ux = dx / distance, uy = dy / distance;
                const forward = Math.min((enemies.get(i) as Enemy).speedUnitsPerSecond * stepSeconds, distance);
                const sideways = Math.sin(weaver.phaseRad) * weaver.weaveSpeedUnitsPerSecond * stepSeconds;
                positions[p + POSITION_X] += ux * forward - uy * sideways;
                positions[p + POSITION_Y] += uy * forward + ux * sideways;
            }
        });
    }
}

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

export class ScatterSystem extends EnemyBehaviourSystem {
    private _scattering = this.createEntityQuery([Scatter, LocalPosition]);

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._scattering);
    }

    onUpdate(): void {
        if (this.world.resources.get(SwarmState).phase !== SwarmPhase.Playing) return;
        const stepMs = simulationStepMs(this.world), stepSeconds = stepMs / MS_PER_SECOND;
        const buffer = commandBufferOf(this.world);
        this._scattering.stream(SCATTER_ROWS).consumeSpans(({start, end, cols, stores, entities}) => {
            const positions = cols.position!, scatters = stores.scatter!;
            for (let i = start; i < end; i++) {
                const scatter = scatters.get(i) as Scatter;
                const p = i * POSITION_STRIDE;
                positions[p + POSITION_X] += scatter.xUnitsPerSecond * stepSeconds;
                positions[p + POSITION_Y] += scatter.yUnitsPerSecond * stepSeconds;
                scatter.remainingMs -= stepMs;
                if (scatter.remainingMs <= 0) buffer.removeComponent(entities[i], Scatter);
            }
        });
    }
}

export class EnemyShotSoundSystem extends System {
    private _shots = this.createEntityQuery([EnemyShot]);
    private _heard = NO_SHOTS;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._shots);
    }

    onUpdate(): void {
        if (!isConnectedClient(this.world)) return;
        this._heard = NO_SHOTS;
        this._shots.stream(SHOT_ROWS).consume(({shot}) => {
            if (shot.heard) return Unchanged;
            shot.heard = true;
            this._heard++;
            return undefined;
        });
        playEnemyShotSounds(this.world, this._heard);
    }
}
