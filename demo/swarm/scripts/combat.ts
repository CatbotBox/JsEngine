import {System} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, World} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {PhysicsWorld, SphereCollider} from "@jsengine/engine/physics";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition, LocalToWorld, MAT4_FLOATS_SHIFT, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y, MAT4_TRANSLATION_Z} from "@jsengine/engine/translation";
import {PrefabSpawner} from "@jsengine/engine/scene";
import {Lifetime, Velocity} from "@jsengine/engine/motion";
import {asFloat32Array} from "@jsengine/engine/math";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {Bullet, Enemy, Ship, Spark} from "./components";
import {BOMB_PRIORITY, BULLET_HIT_PRIORITY, SHIP_CONTACT_PRIORITY, SPARK_FADE_PRIORITY} from "./frameOrder";
import {SwarmPhase, SwarmState} from "./resources";
import {commandBufferOf, HIDDEN_OPACITY, randomOf, requirePrefab} from "./simulation";
import {MS_PER_SECOND, SwarmConfig} from "./config";
import type {SparkConfig} from "./config";
import {playBombSound, playGameOverSound, playHitSounds} from "./sounds";
import {rumbleOnBomb, rumbleOnShipHit} from "./rumble";

const FULL_TURN_RAD = 2 * Math.PI;
const DEFEATED_HIT_POINTS = 0;
const SHIP_PLANE_Z = 0;

function spawnSparks(buffer: EntityCommandBuffer, world: World, sparks: SparkConfig, x: number, y: number, count: number, reachUnits: number): void {
    const random = randomOf(world), spawner = world.resources.get(PrefabSpawner);
    const prefab = requirePrefab(sparks.prefab, "sparks.prefab");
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

function spawnShockwave(buffer: EntityCommandBuffer, world: World, x: number, y: number): void {
    const prefab = requirePrefab(world.resources.get(SwarmConfig).bomb.shockwave, "bomb.shockwave");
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
    const prefab = requirePrefab(world.resources.get(SwarmConfig).explosion.prefab, "explosion.prefab");
    const position = world.resources.get(PrefabSpawner).spawn(buffer, prefab).rootComponent(LocalPosition);
    position.x = matrix[MAT4_TRANSLATION_X];
    position.y = matrix[MAT4_TRANSLATION_Y];
}

// Zero HP and hide now: other hits this frame skip the enemy before the ECB destroys it.
function removeEnemy(buffer: EntityCommandBuffer, world: World, entity: Entity, enemy: Enemy): void {
    enemy.hitPoints = DEFEATED_HIT_POINTS;
    const sprite = spriteOf(world, entity);
    if (sprite !== undefined) sprite.opacity = HIDDEN_OPACITY;
    spawnExplosionAtEntity(buffer, world, entity);
    buffer.destroyEntity(entity);
}

function scoreEnemy(state: SwarmState, enemy: Enemy): void {
    state.score += enemy.points;
    state.kills++;
}

export class SparkFadeSystem extends System {
    private _fading = this.createEntityQuery([Spark, Lifetime, Sprite]);

    override priority(): number {
        return SPARK_FADE_PRIORITY;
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

    override priority(): number {
        return BULLET_HIT_PRIORITY;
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
        playHitSounds(this.world, this._hitsThisFrame);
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
    private _actions!: ProjectInputActions;

    override priority(): number {
        return BOMB_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(PhysicsWorld);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState);
        if (state.phase !== SwarmPhase.Playing || state.bombs <= 0) return;
        if (!this.world.resources.get(Input).actionPressed(this._actions.bomb)) return;
        state.bombs--;
        playBombSound(this.world);
        rumbleOnBomb(this.world);
        const config = this.world.resources.get(SwarmConfig);
        const radius = config.bomb.radiusUnits;
        const physics = this.world.resources.get(PhysicsWorld);
        const buffer = commandBufferOf(this.world);
        const touching = physics.overlapSphere(state.shipX, state.shipY, SHIP_PLANE_Z, radius);
        const hits = physics.hits;
        for (let k = 0; k < touching; k++) {
            const entity = physics.entityOf(hits[k]);
            const enemy = liveEnemyOf(this.world, entity);
            if (enemy === undefined) continue;
            scoreEnemy(state, enemy);
            removeEnemy(buffer, this.world, entity, enemy);
        }
        spawnShockwave(buffer, this.world, state.shipX, state.shipY);
    }
}

export class ShipContactSystem extends System {
    private _ship = this.createEntityQuery([Ship, SphereCollider]);

    override priority(): number {
        return SHIP_CONTACT_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(PhysicsWorld);
        this.requireAnyForUpdate(this._ship);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState);
        if (state.phase !== SwarmPhase.Playing || state.invulnerableRemainingMs > 0) return;
        const ship = this._ship.tryGetSingleton({collider: SphereCollider});
        if (ship === undefined) return;
        const physics = this.world.resources.get(PhysicsWorld);
        const touching = physics.overlapSphere(state.shipX, state.shipY, SHIP_PLANE_Z, ship.collider.radiusUnits);
        const hits = physics.hits;
        for (let k = 0; k < touching; k++) {
            const entity = physics.entityOf(hits[k]);
            const enemy = liveEnemyOf(this.world, entity);
            if (enemy === undefined) continue;
            this.loseLife(state, this.world.resources.get(SwarmConfig), entity, enemy);
            return;
        }
    }

    private loseLife(state: SwarmState, config: SwarmConfig, entity: Entity, enemy: Enemy): void {
        const buffer = commandBufferOf(this.world), sparks = config.sparks;
        removeEnemy(buffer, this.world, entity, enemy);
        state.lives--;
        rumbleOnShipHit(this.world);
        if (state.lives > 0) {
            state.invulnerableRemainingMs = config.ship.invulnerabilityMs;
            spawnSparks(buffer, this.world, sparks, state.shipX, state.shipY, sparks.lifeLostCount, sparks.lifeLostReachUnits);
            return;
        }
        state.phase = SwarmPhase.GameOver;
        playGameOverSound(this.world);
        spawnSparks(buffer, this.world, sparks, state.shipX, state.shipY, sparks.shipDestroyedCount, sparks.shipDestroyedReachUnits);
    }
}
