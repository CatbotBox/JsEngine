import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, SystemCtor, World} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup, PhysicsWorld, SphereCollider} from "@jsengine/engine/physics";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition, LocalToWorld, MAT4_FLOATS_SHIFT, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y, MAT4_TRANSLATION_Z} from "@jsengine/engine/translation";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {Lifetime, Velocity} from "@jsengine/engine/motion";
import {asFloat32Array, FULL_TURN_RAD, MS_PER_SECOND, seededRandomOf} from "@jsengine/engine/math";
import {ticksPerSnapshotOf} from "@jsengine/engine/network";
import {Bullet, Enemy, EnemyShot, Explosive, HIDDEN_OPACITY, Needle, Ship, ShipCommand, Spark} from "../components";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/config";
import type {SparkConfig} from "../../generated/config";
import {isServerHost, presentsEffects, simulationStepMs, SWARM_CONFIG_FILE} from "../session";
import {playBombSound, playBurstSound, playGameOverSound, playHitSounds} from "../audio/sounds";
import {rumbleOnBomb, rumbleOnShipHit} from "../fx/rumble";
import {shipLoadoutOf} from "../augments/augments";
import {shockwaveFor, spawnEffectAt} from "../fx/effects";
import {splitIfSplitter} from "../enemies/enemies";
import {breakCombo, HitFlashes, KillCause, presentBombPopup, scoreKill, startHitStop, startShake} from "../fx/feel";
import {bossOf} from "../bosses/bosses";
import {presentDefeatIfBoss} from "../bosses/bossEffects";

const DEFEATED_HIT_POINTS = 0;
const SHIP_PLANE_Z = 0;
const EXPIRY_MARGIN_TICKS = 1;
const NEXT_COUNT = 1;
const MIN_HIT_DAMAGE = 1;
const NO_ARMOUR = 0;
const SHOCKWAVE_PREFAB_FIELD = "SwarmConfig.bomb.shockwaves[].prefab";
const SHIP_HIT_FIELD = "SwarmConfig.effects.shipHit";
const BOMB_ROWS = {write: {ship: Ship, command: ShipCommand}};
const CONTACT_ROWS = {read: {collider: SphereCollider}, write: {ship: Ship}};
const HIT_ROWS = {read: {collider: SphereCollider, localToWorld: LocalToWorld}, write: {bullet: Bullet}, optional: {needle: Needle, explosive: Explosive}};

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

function splitAt(buffer: EntityCommandBuffer, world: World, entity: Entity): void {
    const position = world.entityManager.getComponent<LocalPosition>(entity, LocalPosition);
    if (position !== undefined) splitIfSplitter(buffer, world, entity, position.x, position.y);
}

function woundEnemy(world: World, entity: Entity, enemy: Enemy): void {
    const sprite = spriteOf(world, entity);
    if (sprite === undefined) return;
    if (!presentsEffects(world)) {
        sprite.tint = enemy.woundedTint;
        return;
    }
    world.resources.getOrCreate(HitFlashes).flash(entity, sprite, world.resources.get(SwarmConfig).feel.hitFlashMs);
}

function removeEnemy(buffer: EntityCommandBuffer, world: World, entity: Entity, enemy: Enemy): void {
    defeatAndHideNow(world, entity, enemy);
    splitAt(buffer, world, entity);
    if (presentsEffects(world)) presentDefeatIfBoss(buffer, world, entity);
    if (isServerHost(world)) {
        expireAfterNextSnapshot(buffer, world, entity);
        return;
    }
    spawnExplosionAtEntity(buffer, world, entity);
    buffer.destroyEntity(entity);
}

function spendShot(buffer: EntityCommandBuffer, world: World, entity: Entity): boolean {
    const shot = world.entityManager.getComponent<EnemyShot>(entity, EnemyShot);
    if (shot === undefined || shot.spent) return false;
    shot.spent = true;
    buffer.destroyEntity(entity);
    return true;
}

function armourOf(enemy: Enemy): number {
    return Math.max(NO_ARMOUR, enemy.armour);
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
    private readonly _explosionXs: number[] = [];
    private readonly _explosionYs: number[] = [];
    private readonly _explosionZs: number[] = [];
    private readonly _explosionRadii: number[] = [];
    private readonly _explosionDamages: number[] = [];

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
        this._explosionXs.length = 0;
        this._bullets.stream(HIT_ROWS).consumeSpans(({start, end, cols, stores, entities}) => {
            const radii = cols.collider!, matrices = cols.localToWorld!, bullets = stores.bullet!, needles = stores.needle, explosives = stores.explosive;
            for (let i = start; i < end; i++) {
                const bullet = bullets.get(i) as Bullet;
                if (bullet.remainingDamage <= 0) continue;
                const m = i << MAT4_FLOATS_SHIFT;
                const x = matrices[m + MAT4_TRANSLATION_X], y = matrices[m + MAT4_TRANSLATION_Y], z = matrices[m + MAT4_TRANSLATION_Z];
                const touching = physics.overlapSphere(x, y, z, radii[i]);
                this.damageTouching(state, buffer, physics, bullet, needles?.get(i) as Needle | undefined, touching);
                if (bullet.remainingDamage > 0) continue;
                buffer.destroyEntity(entities[i]);
                const explosive = explosives?.get(i) as Explosive | undefined;
                if (explosive !== undefined) this.queueExplosion(x, y, z, explosive);
            }
        });
        for (let i = 0; i < this._explosionXs.length; i++) this.explode(state, buffer, physics, i);
        if (presentsEffects(this.world)) playHitSounds(this.world, this._hitsThisFrame);
    }

    private queueExplosion(x: number, y: number, z: number, explosive: Explosive): void {
        const index = this._explosionXs.length;
        this._explosionXs.push(x);
        this._explosionYs[index] = y;
        this._explosionZs[index] = z;
        this._explosionRadii[index] = explosive.radiusUnits;
        this._explosionDamages[index] = explosive.damage;
    }

    private explode(state: SwarmState, buffer: EntityCommandBuffer, physics: PhysicsWorld, index: number): void {
        const x = this._explosionXs[index], y = this._explosionYs[index], damage = this._explosionDamages[index];
        const touching = physics.overlapSphere(x, y, this._explosionZs[index], this._explosionRadii[index]);
        const hits = physics.hits;
        for (let k = 0; k < touching; k++) {
            const entity = physics.entityOf(hits[k]);
            const enemy = liveEnemyOf(this.world, entity);
            if (enemy !== undefined) this.damage(state, buffer, entity, enemy, damage);
        }
        if (!presentsEffects(this.world)) return;
        spawnExplosionAt(buffer, this.world, x, y);
        playBurstSound(this.world);
    }

    private damageTouching(state: SwarmState, buffer: EntityCommandBuffer, physics: PhysicsWorld, bullet: Bullet, needle: Needle | undefined, touching: number): void {
        const hits = physics.hits;
        for (let k = 0; k < touching && bullet.remainingDamage > 0; k++) {
            const entity = physics.entityOf(hits[k]);
            const enemy = liveEnemyOf(this.world, entity);
            if (enemy === undefined) continue;
            if (needle === undefined) {
                const armour = armourOf(enemy);
                const dealt = this.damage(state, buffer, entity, enemy, bullet.remainingDamage);
                bullet.remainingDamage -= Math.ceil(dealt / enemy.damageTakenMultiplier) + armour;
                continue;
            }
            if (needle.hitEnemies.includes(entity)) continue;
            needle.hitEnemies.push(entity);
            this.damage(state, buffer, entity, enemy, bullet.remainingDamage);
            bullet.remainingDamage -= needle.damageLossPerHit;
        }
    }

    private damage(state: SwarmState, buffer: EntityCommandBuffer, entity: Entity, enemy: Enemy, damage: number): number {
        const dealt = Math.min(Math.max(MIN_HIT_DAMAGE, damage - armourOf(enemy)) * enemy.damageTakenMultiplier, enemy.hitPoints);
        enemy.hitPoints -= dealt;
        this._hitsThisFrame++;
        if (enemy.hitPoints > 0) {
            woundEnemy(this.world, entity, enemy);
            return dealt;
        }
        scoreKill(this.world, state, entity, enemy, KillCause.Shot);
        removeEnemy(buffer, this.world, entity, enemy);
        return dealt;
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
        const radius = shipLoadoutOf(world, ship.model).bombRadiusUnits, bossDamage = world.resources.get(SwarmConfig).bosses.bombDamage;
        const touching = physics.overlapSphere(ship.xUnits, ship.yUnits, SHIP_PLANE_Z, radius);
        const hits = physics.hits;
        let points = 0, kills = 0;
        for (let k = 0; k < touching; k++) {
            const entity = physics.entityOf(hits[k]);
            const enemy = liveEnemyOf(world, entity);
            if (enemy === undefined) {
                spendShot(buffer, world, entity);
                continue;
            }
            if (enemy.hitPoints > bossDamage && bossOf(world, entity) !== undefined) {
                enemy.hitPoints -= bossDamage;
                woundEnemy(world, entity, enemy);
                continue;
            }
            points += scoreKill(world, state, entity, enemy, KillCause.Bomb);
            kills++;
            removeEnemy(buffer, world, entity, enemy);
        }
        if (!effects) return;
        const feel = world.resources.get(SwarmConfig).feel;
        startHitStop(state, feel.hitStop.bombMs);
        startShake(state, feel.shake.bomb);
        presentBombPopup(world, points, kills, ship.xUnits, ship.yUnits);
        spawnShockwave(buffer, world, ship.xUnits, ship.yUnits, radius);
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
        const buffer = commandBufferOf(this.world);
        for (let k = 0; k < touching; k++) {
            const entity = physics.entityOf(hits[k]);
            const enemy = liveEnemyOf(this.world, entity);
            if (enemy !== undefined) {
                if (bossOf(this.world, entity) === undefined) removeEnemy(buffer, this.world, entity, enemy);
            } else if (!spendShot(buffer, this.world, entity)) continue;
            this.loseLife(this._state, this.world.resources.get(SwarmConfig), ship);
            return true;
        }
        return false;
    }

    private loseLife(state: SwarmState, config: SwarmConfig, ship: Ship): void {
        const world = this.world, buffer = commandBufferOf(world), sparks = config.sparks, effects = presentsEffects(world), feel = config.feel;
        state.lives--;
        ship.hitsTaken += NEXT_COUNT;
        breakCombo(state);
        if (effects) {
            rumbleOnShipHit(world);
            startHitStop(state, feel.hitStop.lifeLostMs);
        }
        if (state.lives > 0) {
            ship.invulnerableRemainingMs = config.ship.invulnerabilityMs;
            if (!effects) return;
            startShake(state, feel.shake.lifeLost);
            spawnShipHit(buffer, world, ship.xUnits, ship.yUnits);
            return;
        }
        state.phase = SwarmPhase.GameOver;
        if (!effects) return;
        startShake(state, feel.shake.gameOver);
        playGameOverSound(world);
        spawnSparks(buffer, world, sparks, ship.xUnits, ship.yUnits, sparks.shipDestroyedCount, sparks.shipDestroyedReachUnits);
    }
}
