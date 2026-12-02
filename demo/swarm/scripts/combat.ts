import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, SystemCtor, World} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup, PhysicsWorld, SphereCollider} from "@jsengine/engine/physics";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition, LocalToWorld, MAT4_FLOATS_SHIFT, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y, MAT4_TRANSLATION_Z} from "@jsengine/engine/translation";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {Lifetime, Velocity} from "@jsengine/engine/motion";
import {asFloat32Array, FULL_TURN_RAD, MS_PER_SECOND, seededRandomOf} from "@jsengine/engine/math";
import {ticksPerSnapshotOf} from "@jsengine/engine/network";
import {Bullet, Enemy, HIDDEN_OPACITY, Ship, ShipCommand, Spark} from "./components";
import {SwarmConfig, SwarmPhase, SwarmState} from "../generated/config";
import type {SparkConfig} from "../generated/config";
import {isServerHost, presentsEffects, simulationStepMs, SWARM_CONFIG_FILE} from "./session";
import {playBombSound, playGameOverSound, playHitSounds} from "./sounds";
import {rumbleOnBomb, rumbleOnShipHit} from "./rumble";
import {shipLoadoutOf} from "./augments";
import {shockwaveFor, spawnEffectAt} from "./effects";

const DEFEATED_HIT_POINTS = 0;
const SHIP_PLANE_Z = 0;
const EXPIRY_MARGIN_TICKS = 1;
const NEXT_COUNT = 1;
const SHOCKWAVE_PREFAB_FIELD = "SwarmConfig.bomb.shockwaves[].prefab";
const SHIP_HIT_FIELD = "SwarmConfig.effects.shipHit";
const BOMB_ROWS = {write: {ship: Ship, command: ShipCommand}};
const CONTACT_ROWS = {read: {collider: SphereCollider}, write: {ship: Ship}};

export function spawnSparks(buffer: EntityCommandBuffer, world: World, sparks: SparkConfig, x: number, y: number, count: number, reachUnits: number): void {
    const random = seededRandomOf(world, world.resources.get(SwarmConfig).randomSeed), spawner = world.resources.get(PrefabSpawner);
    const prefab = requirePrefab(sparks.prefab, "SwarmConfig.sparks.prefab", SWARM_CONFIG_FILE);
    const tints = sparks.tints;
    for (let i = 0; i < count; i++) {
        const angle = random.next() * FULL_TURN_RAD;
        const lifetimeMs = random.between(sparks.minLifetimeMs, sparks.maxLifetimeMs);
        const speed = reachUnits * random.between(sparks.minReachFraction, sparks.maxReachFraction) * MS_PER_SECOND / lifetimeMs;
        const spark = spawner.spawn(buffer, prefab);
        const velocity = spark.rootComponent(Velocity);
        velocity.xUnitsPerSecond = Math.cos(angle) * speed;
        velocity.yUnitsPerSecond = Math.sin(angle) * speed;
        const lifetime = spark.rootComponent(Lifetime);
        lifetime.durationMs = lifetimeMs;
        lifetime.remainingMs = lifetimeMs;
        if (tints.length > 0) spark.rootComponent(Sprite).tint = tints[random.indexBelow(tints.length)];
        const position = spark.rootComponent(LocalPosition);
        position.x = x;
        position.y = y;
    }
}

export function spawnShockwave(buffer: EntityCommandBuffer, world: World, x: number, y: number, radiusUnits: number): void {
    const variant = shockwaveFor(world.resources.get(SwarmConfig).bomb.shockwaves, radiusUnits);
    spawnEffectAt(buffer, world, variant.prefab, SHOCKWAVE_PREFAB_FIELD, x, y);
}

export function spawnShipHit(buffer: EntityCommandBuffer, world: World, x: number, y: number): void {
    spawnEffectAt(buffer, world, world.resources.get(SwarmConfig).effects.shipHit, SHIP_HIT_FIELD, x, y);
}

export function spawnExplosionAt(buffer: EntityCommandBuffer, world: World, x: number, y: number): void {
    const prefab = requirePrefab(world.resources.get(SwarmConfig).explosion.prefab, "SwarmConfig.explosion.prefab", SWARM_CONFIG_FILE);
    const position = world.resources.get(PrefabSpawner).spawn(buffer, prefab).rootComponent(LocalPosition);
    position.x = x;
    position.y = y;
}

function liveEnemyOf(world: World, entity: Entity): Enemy | undefined {
    const enemy = world.entityManager.getComponent<Enemy>(entity, Enemy);
    return enemy !== undefined && enemy.hitPoints > 0 ? enemy : undefined;
}

function spriteOf(world: World, entity: Entity): Sprite | undefined {
    return world.entityManager.getComponent<Sprite>(entity, Sprite);
}

function spawnExplosionAtEntity(buffer: EntityCommandBuffer, world: World, entity: Entity): void {
    const localToWorld = world.entityManager.getComponent<LocalToWorld>(entity, LocalToWorld);
    if (localToWorld === undefined) return;
    const matrix = asFloat32Array(localToWorld.matrix);
    spawnExplosionAt(buffer, world, matrix[MAT4_TRANSLATION_X], matrix[MAT4_TRANSLATION_Y]);
}

function expireAfterNextSnapshot(buffer: EntityCommandBuffer, world: World, entity: Entity): void {
    const lifetime = new Lifetime();
    lifetime.durationMs = (ticksPerSnapshotOf(world) + EXPIRY_MARGIN_TICKS) * simulationStepMs(world);
    lifetime.remainingMs = lifetime.durationMs;
    buffer.addComponent(entity, lifetime);
}

function defeatAndHideNow(world: World, entity: Entity, enemy: Enemy): void {
    enemy.hitPoints = DEFEATED_HIT_POINTS;
    const sprite = spriteOf(world, entity);
    if (sprite !== undefined) sprite.opacity = HIDDEN_OPACITY;
}

function removeEnemy(buffer: EntityCommandBuffer, world: World, entity: Entity, enemy: Enemy): void {
    defeatAndHideNow(world, entity, enemy);
    if (isServerHost(world)) {
        expireAfterNextSnapshot(buffer, world, entity);
        return;
    }
    spawnExplosionAtEntity(buffer, world, entity);
    buffer.destroyEntity(entity);
}

function scoreEnemy(state: SwarmState, enemy: Enemy): void {
    state.score += enemy.points;
    state.kills++;
}

export class SparkFadeSystem extends System {
    private _fading = this.createEntityQuery([Spark, Lifetime, Sprite]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._fading);
    }

    onUpdate(): void {
        this._fading.stream({read: {lifetime: Lifetime}, write: {sprite: Sprite}}).consume(({lifetime, sprite}) => {
            sprite.opacity = Math.max(HIDDEN_OPACITY, lifetime.remainingMs / lifetime.durationMs);
        });
    }
}

export class BulletHitSystem extends System {
    private _bullets = this.createEntityQuery([Bullet, SphereCollider, LocalToWorld]);
    private _hitsThisFrame = 0;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(PhysicsWorld);
        this.requireAnyForUpdate(this._bullets);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState);
        if (state.phase !== SwarmPhase.Playing) return;
        const physics = this.world.resources.get(PhysicsWorld);
        const buffer = commandBufferOf(this.world);
        this._hitsThisFrame = 0;
        this._bullets.stream({read: {collider: SphereCollider, localToWorld: LocalToWorld}, write: {bullet: Bullet}}).consumeSpans(({start, end, cols, stores, entities}) => {
            const radii = cols.collider!, matrices = cols.localToWorld!, bullets = stores.bullet!;
            for (let i = start; i < end; i++) {
                const bullet = bullets.get(i) as Bullet;
                if (bullet.remainingDamage <= 0) continue;
                const m = i << MAT4_FLOATS_SHIFT;
                const touching = physics.overlapSphere(matrices[m + MAT4_TRANSLATION_X], matrices[m + MAT4_TRANSLATION_Y], matrices[m + MAT4_TRANSLATION_Z], radii[i]);
                this.damageTouching(state, buffer, physics, bullet, touching);
                if (bullet.remainingDamage <= 0) buffer.destroyEntity(entities[i]);
            }
        });
        if (presentsEffects(this.world)) playHitSounds(this.world, this._hitsThisFrame);
    }

    private damageTouching(state: SwarmState, buffer: EntityCommandBuffer, physics: PhysicsWorld, bullet: Bullet, touching: number): void {
        const hits = physics.hits;
        for (let k = 0; k < touching && bullet.remainingDamage > 0; k++) {
            const entity = physics.entityOf(hits[k]);
            const enemy = liveEnemyOf(this.world, entity);
            if (enemy === undefined) continue;
            const dealt = Math.min(bullet.remainingDamage, enemy.hitPoints);
            enemy.hitPoints -= dealt;
            bullet.remainingDamage -= dealt;
            this._hitsThisFrame++;
            if (enemy.hitPoints > 0) {
                const sprite = spriteOf(this.world, entity);
                if (sprite !== undefined) sprite.tint = enemy.woundedTint;
                continue;
            }
            scoreEnemy(state, enemy);
            removeEnemy(buffer, this.world, entity, enemy);
        }
    }
}

export class BombSystem extends System {
    private _ships = this.createEntityQuery([Ship, ShipCommand]);
    private _state!: SwarmState;
    private _buffer!: EntityCommandBuffer;
    private _physics!: PhysicsWorld;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [BulletHitSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(PhysicsWorld);
        this.requireAnyForUpdate(this._ships);
    }

    onUpdate(): void {
        this._state = this.world.resources.get(SwarmState);
        this._physics = this.world.resources.get(PhysicsWorld);
        this._buffer = commandBufferOf(this.world);
        this._ships.stream(BOMB_ROWS).consume(({ship, command}) => {
            if (command.bombPresses === command.appliedBombPresses) return Unchanged;
            command.appliedBombPresses = command.bombPresses;
            if (this._state.phase === SwarmPhase.Playing && this._state.bombs > 0) this.detonate(ship);
            return undefined;
        });
    }

    private detonate(ship: Ship): void {
        const state = this._state, world = this.world, buffer = this._buffer, physics = this._physics;
        state.bombs--;
        ship.bombsDropped += NEXT_COUNT;
        const effects = presentsEffects(world);
        if (effects) {
            playBombSound(world);
            rumbleOnBomb(world);
        }
        const radius = shipLoadoutOf(world).bombRadiusUnits;
        const touching = physics.overlapSphere(ship.xUnits, ship.yUnits, SHIP_PLANE_Z, radius);
        const hits = physics.hits;
        for (let k = 0; k < touching; k++) {
            const entity = physics.entityOf(hits[k]);
            const enemy = liveEnemyOf(world, entity);
            if (enemy === undefined) continue;
            scoreEnemy(state, enemy);
            removeEnemy(buffer, world, entity, enemy);
        }
        if (effects) spawnShockwave(buffer, world, ship.xUnits, ship.yUnits, radius);
    }
}

export class ShipContactSystem extends System {
    private _ships = this.createEntityQuery([Ship, SphereCollider]);
    private _state!: SwarmState;
    private _physics!: PhysicsWorld;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [BombSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(PhysicsWorld);
        this.requireAnyForUpdate(this._ships);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState);
        if (state.phase !== SwarmPhase.Playing) return;
        this._state = state;
        this._physics = this.world.resources.get(PhysicsWorld);
        this._ships.stream(CONTACT_ROWS).consume(({collider, ship}) => {
            if (this._state.phase !== SwarmPhase.Playing || ship.invulnerableRemainingMs > 0) return Unchanged;
            return this.touchesEnemy(ship, collider.radiusUnits) ? undefined : Unchanged;
        });
    }

    private touchesEnemy(ship: Ship, radiusUnits: number): boolean {
        const physics = this._physics;
        const touching = physics.overlapSphere(ship.xUnits, ship.yUnits, SHIP_PLANE_Z, radiusUnits);
        const hits = physics.hits;
        for (let k = 0; k < touching; k++) {
            const entity = physics.entityOf(hits[k]);
            const enemy = liveEnemyOf(this.world, entity);
            if (enemy === undefined) continue;
            this.loseLife(this._state, this.world.resources.get(SwarmConfig), entity, enemy, ship);
            return true;
        }
        return false;
    }

    private loseLife(state: SwarmState, config: SwarmConfig, entity: Entity, enemy: Enemy, ship: Ship): void {
        const world = this.world, buffer = commandBufferOf(world), sparks = config.sparks, effects = presentsEffects(world);
        removeEnemy(buffer, world, entity, enemy);
        state.lives--;
        ship.hitsTaken += NEXT_COUNT;
        if (effects) rumbleOnShipHit(world);
        if (state.lives > 0) {
            ship.invulnerableRemainingMs = config.ship.invulnerabilityMs;
            if (effects) spawnShipHit(buffer, world, ship.xUnits, ship.yUnits);
            return;
        }
        state.phase = SwarmPhase.GameOver;
        if (!effects) return;
        playGameOverSound(world);
        spawnSparks(buffer, world, sparks, ship.xUnits, ship.yUnits, sparks.shipDestroyedCount, sparks.shipDestroyedReachUnits);
    }
}
