import {System} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, World} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {PrefabSpawner} from "@jsengine/engine/scene";
import {swarmActionsOf} from "./actions";
import type {SwarmActions} from "./actions";
import {Bullet, Enemy, EnemyShot, Explosive, Needle} from "./components";
import {spawnBombEffect, spawnEffect} from "./effects";
import {breakCombo, fadeHitFlash, flashEnemy, KillCause, queueBombPopup, queueDeathPopUnlessPopping, scoreKill, startHitStop, startShake} from "./feel";
import {EnemyGrid} from "./enemyGrid";
import {BOMB_PRIORITY, BROADPHASE_PRIORITY, BULLET_HIT_PRIORITY, ENEMY_SHOT_HIT_PRIORITY, SHIP_CONTACT_PRIORITY} from "./frameOrder";
import {ShipLoadout, SwarmPhase, SwarmState} from "./resources";
import {
    commandBufferOf,
    ENEMY_PREFAB_FIELD,
    fullExtentOf,
    HIDDEN_OPACITY,
    NO_EXTENT,
    POSITION_STRIDE,
    POSITION_X,
    POSITION_Y,
    requirePrefab,
    simulationStepMs,
    SwarmArena,
    WIDTH_UNITS_PER_SCREEN_UNIT_Y,
} from "./simulation";
import {SwarmConfig} from "./config";

const DEFEATED_HIT_POINTS = 0;
const MIN_HIT_DAMAGE = 1;

interface Explosion {
    readonly x: number;
    readonly y: number;
    readonly radiusUnits: number;
    readonly damage: number;
}

export function loseLife(world: World, state: SwarmState, config: SwarmConfig): void {
    const buffer = commandBufferOf(world);
    state.lives--;
    breakCombo(state);
    startHitStop(state, config.feel.hitStop.lifeLostMs);
    if (state.lives > 0) {
        state.invulnerableRemainingMs = config.ship.invulnerabilityMs;
        startShake(state, config.feel.shake.lifeLost);
        spawnEffect(buffer, world, "shipHit", state.shipX, state.shipY);
        return;
    }
    state.phase = SwarmPhase.GameOver;
    startShake(state, config.feel.shake.gameOver);
    spawnEffect(buffer, world, "shipDestroyed", state.shipX, state.shipY);
}

export function maxEnemyRadiusUnits(world: World, grid: EnemyGrid): number {
    const spawner = world.resources.get(PrefabSpawner);
    let max = grid.maxRadiusUnits;
    for (const enemy of world.resources.get(SwarmConfig).waves.enemies) {
        const radius = spawner.templateOf(requirePrefab(enemy.prefab, ENEMY_PREFAB_FIELD)).rootComponentDefaults(Enemy)?.radiusUnits ?? NO_EXTENT;
        if (radius > max) max = radius;
    }
    return max;
}

// Zero HP and hide now: other hits this frame skip the enemy before the ECB destroys it.
function removeEnemyAt(world: World, buffer: EntityCommandBuffer, grid: EnemyGrid, index: number): void {
    const entity = grid.entities[index] as Entity;
    grid.enemies[index].hitPoints = DEFEATED_HIT_POINTS;
    grid.sprites[index].opacity = HIDDEN_OPACITY;
    buffer.destroyEntity(entity);
    queueDeathPopUnlessPopping(world, entity, grid.x[index], grid.y[index]);
}

function scoreEnemyAt(world: World, state: SwarmState, grid: EnemyGrid, index: number, cause: KillCause): number {
    return scoreKill(world, state, grid.enemies[index], grid.x[index], grid.y[index], cause);
}

function damageEnemyAt(world: World, state: SwarmState, buffer: EntityCommandBuffer, grid: EnemyGrid, index: number, damage: number): number {
    const enemy = grid.enemies[index];
    const dealt = Math.min(Math.max(MIN_HIT_DAMAGE, damage - enemy.armour), enemy.hitPoints);
    enemy.hitPoints -= dealt;
    if (enemy.hitPoints > 0) {
        flashEnemy(enemy, grid.sprites[index], world.resources.get(SwarmConfig).feel.hitFlashMs);
        return dealt;
    }
    scoreEnemyAt(world, state, grid, index, KillCause.Shot);
    removeEnemyAt(world, buffer, grid, index);
    return dealt;
}

// Never gated: a frame with no enemies must still reset the grid, or consumers would see last frame's enemies.
export class EnemyBroadphaseSystem extends System {
    private _enemies = this.createEntityQuery([Enemy, LocalPosition, Sprite]);

    override priority(): number {
        return BROADPHASE_PRIORITY;
    }

    protected onCreate(): void {
        this.world.resources.getOrCreate(EnemyGrid);
        this.requireResourceForUpdate(SwarmArena);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(SwarmState);
    }

    onUpdate(): void {
        const arena = this.world.resources.get(SwarmArena);
        const stepMs = simulationStepMs(this.world);
        const arenaConfig = this.world.resources.get(SwarmConfig).arena;
        const grid = this.world.resources.get(EnemyGrid);
        const halfWidth = arena.halfWidthUnits + arenaConfig.broadphaseMarginUnits;
        const halfHeight = arena.halfHeightUnits * WIDTH_UNITS_PER_SCREEN_UNIT_Y + arenaConfig.broadphaseMarginUnits;
        grid.begin(-halfWidth, -halfHeight, fullExtentOf(halfWidth), fullExtentOf(halfHeight), arenaConfig.broadphaseCellSizeUnits, this._enemies.enabledEntityCount());
        this._enemies.stream({read: {enemy: Enemy, position: LocalPosition, sprite: Sprite}}).consumeSpans(({start, end, cols, stores, entities}) => {
            const positions = cols.position!, enemies = stores.enemy!, sprites = stores.sprite!;
            for (let i = start; i < end; i++) {
                const p = i * POSITION_STRIDE;
                const enemy = enemies.get(i) as Enemy, sprite = sprites.get(i) as Sprite;
                if (enemy.hitFlashRemainingMs > 0) fadeHitFlash(enemy, sprite, stepMs);
                grid.add(positions[p + POSITION_X], positions[p + POSITION_Y] * WIDTH_UNITS_PER_SCREEN_UNIT_Y, entities[i], enemy, sprite);
            }
        });
        grid.finish();
    }
}

export class BulletHitSystem extends System {
    private _bullets = this.createEntityQuery([Bullet, LocalPosition]);

    override priority(): number {
        return BULLET_HIT_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(EnemyGrid);
        this.requireAnyForUpdate(this._bullets);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState);
        const grid = this.world.resources.get(EnemyGrid);
        if (state.phase !== SwarmPhase.Playing || grid.count === 0) return;
        const buffer = commandBufferOf(this.world);
        const maxEnemyRadius = maxEnemyRadiusUnits(this.world, grid);
        const explosions: Explosion[] = [];
        this._bullets.stream({read: {position: LocalPosition}, write: {bullet: Bullet}, optional: {needle: Needle, explosive: Explosive}}).consumeSpans(({start, end, cols, stores, entities}) => {
            const positions = cols.position!, bullets = stores.bullet!, needles = stores.needle, explosives = stores.explosive;
            for (let i = start; i < end; i++) {
                const bullet = bullets.get(i) as Bullet;
                if (bullet.remainingDamage <= 0) continue;
                const p = i * POSITION_STRIDE;
                const x = positions[p + POSITION_X], y = positions[p + POSITION_Y] * WIDTH_UNITS_PER_SCREEN_UNIT_Y;
                const touching = grid.gatherTouching(x, y, bullet.radiusUnits, maxEnemyRadius);
                if (touching === 0) continue;
                const needle = needles?.get(i) as Needle | undefined;
                for (let k = 0; k < touching && bullet.remainingDamage > 0; k++) {
                    const index = grid.candidates[k];
                    if (needle === undefined) {
                        const armour = grid.enemies[index].armour;
                        bullet.remainingDamage -= damageEnemyAt(this.world, state, buffer, grid, index, bullet.remainingDamage) + armour;
                        continue;
                    }
                    const enemyEntity = grid.entities[index] as Entity;
                    if (needle.hitEnemies.includes(enemyEntity)) continue;
                    needle.hitEnemies.push(enemyEntity);
                    damageEnemyAt(this.world, state, buffer, grid, index, bullet.remainingDamage);
                    bullet.remainingDamage -= needle.damageLossPerHit;
                }
                if (bullet.remainingDamage > 0) continue;
                buffer.destroyEntity(entities[i]);
                const explosive = explosives?.get(i) as Explosive | undefined;
                if (explosive !== undefined) explosions.push({x, y, radiusUnits: explosive.radiusUnits, damage: explosive.damage});
            }
        });
        for (const explosion of explosions) this.explode(state, buffer, grid, explosion, maxEnemyRadius);
    }

    private explode(state: SwarmState, buffer: EntityCommandBuffer, grid: EnemyGrid, explosion: Explosion, maxEnemyRadius: number): void {
        const touching = grid.gatherTouching(explosion.x, explosion.y, explosion.radiusUnits, maxEnemyRadius);
        for (let k = 0; k < touching; k++) damageEnemyAt(this.world, state, buffer, grid, grid.candidates[k], explosion.damage);
        spawnEffect(buffer, this.world, "explosion", explosion.x, explosion.y / WIDTH_UNITS_PER_SCREEN_UNIT_Y);
    }
}

export class BombSystem extends System {
    private _enemyShots = this.createEntityQuery([EnemyShot, LocalPosition]);
    private _actions!: SwarmActions;

    override priority(): number {
        return BOMB_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(EnemyGrid);
        this.world.resources.getOrCreate(ShipLoadout);
        this._actions = swarmActionsOf(this.world);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState);
        if (state.phase !== SwarmPhase.Playing || state.bombs <= 0) return;
        if (!this.world.resources.get(Input).actionPressed(this._actions.Bomb)) return;
        state.bombs--;
        const feel = this.world.resources.get(SwarmConfig).feel;
        startHitStop(state, feel.hitStop.bombMs);
        startShake(state, feel.shake.bomb);
        const radius = this.world.resources.get(ShipLoadout).bombRadiusUnits;
        const grid = this.world.resources.get(EnemyGrid);
        const buffer = commandBufferOf(this.world);
        const touching = grid.gatherTouching(state.shipX, state.shipY * WIDTH_UNITS_PER_SCREEN_UNIT_Y, radius, maxEnemyRadiusUnits(this.world, grid));
        let points = 0;
        for (let k = 0; k < touching; k++) {
            const index = grid.candidates[k];
            points += scoreEnemyAt(this.world, state, grid, index, KillCause.Bomb);
            removeEnemyAt(this.world, buffer, grid, index);
        }
        queueBombPopup(this.world, state, points, touching);
        this.clearEnemyShots(buffer, state.shipX, state.shipY * WIDTH_UNITS_PER_SCREEN_UNIT_Y, radius);
        spawnBombEffect(buffer, this.world, radius, state.shipX, state.shipY);
    }

    private clearEnemyShots(buffer: EntityCommandBuffer, x: number, y: number, radius: number): void {
        const reachSquared = radius * radius;
        this._enemyShots.stream({read: {position: LocalPosition}}).consumeSpans(({start, end, cols, entities}) => {
            const positions = cols.position!;
            for (let i = start; i < end; i++) {
                const p = i * POSITION_STRIDE;
                const dx = positions[p + POSITION_X] - x, dy = positions[p + POSITION_Y] * WIDTH_UNITS_PER_SCREEN_UNIT_Y - y;
                if (dx * dx + dy * dy <= reachSquared) buffer.destroyEntity(entities[i]);
            }
        });
    }
}

export class EnemyShotHitSystem extends System {
    private _enemyShots = this.createEntityQuery([EnemyShot, LocalPosition]);

    override priority(): number {
        return ENEMY_SHOT_HIT_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._enemyShots);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState);
        if (state.phase !== SwarmPhase.Playing || state.invulnerableRemainingMs > 0) return;
        const config = this.world.resources.get(SwarmConfig);
        const shipX = state.shipX, shipY = state.shipY * WIDTH_UNITS_PER_SCREEN_UNIT_Y, shipRadius = config.ship.radiusUnits;
        let hitShot: Entity | undefined;
        this._enemyShots.stream({read: {shot: EnemyShot, position: LocalPosition}}).consumeSpans(({start, end, cols, stores, entities}) => {
            if (hitShot !== undefined) return;
            const positions = cols.position!, shots = stores.shot!;
            for (let i = start; i < end; i++) {
                const p = i * POSITION_STRIDE;
                const dx = positions[p + POSITION_X] - shipX, dy = positions[p + POSITION_Y] * WIDTH_UNITS_PER_SCREEN_UNIT_Y - shipY;
                const reach = shipRadius + (shots.get(i) as EnemyShot).radiusUnits;
                if (dx * dx + dy * dy > reach * reach) continue;
                hitShot = entities[i];
                return;
            }
        });
        if (hitShot === undefined) return;
        commandBufferOf(this.world).destroyEntity(hitShot);
        loseLife(this.world, state, config);
    }
}

export class ShipContactSystem extends System {
    override priority(): number {
        return SHIP_CONTACT_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(EnemyGrid);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState);
        const grid = this.world.resources.get(EnemyGrid);
        if (state.phase !== SwarmPhase.Playing || state.invulnerableRemainingMs > 0 || grid.count === 0) return;
        const config = this.world.resources.get(SwarmConfig);
        const touching = grid.gatherTouching(state.shipX, state.shipY * WIDTH_UNITS_PER_SCREEN_UNIT_Y, config.ship.radiusUnits, maxEnemyRadiusUnits(this.world, grid));
        if (touching === 0) return;
        removeEnemyAt(this.world, commandBufferOf(this.world), grid, grid.candidates[0]);
        loseLife(this.world, state, config);
    }
}
