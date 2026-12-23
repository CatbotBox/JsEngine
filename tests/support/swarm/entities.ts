import {commandBufferOf, EntityQuery} from "../../../src/engine/core";
import type {Component, ComponentCtor, DebugWorld, Entity} from "../../../src/engine/core";
import {Key} from "../../../src/engine/input";
import {LocalPosition} from "../../../src/engine/translation";
import {Bullet} from "../../../demo/swarm/scripts/combat/combatComponents";
import {Boss} from "../../../demo/swarm/scripts/bosses/bossComponents";
import {Enemy, EnemyShot} from "../../../demo/swarm/scripts/enemies/enemyComponents";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../../demo/swarm/generated/config";
import {PrefabSpawner} from "../../../src/engine/scene";
import type {PrefabAsset, SpawnedPrefab} from "../../../src/engine/scene";
import {GREEN_SHIFT, RED_SHIFT} from "../../../src/engine/rendering";
import {Sprite} from "../../../src/engine/rendering/2d";
import type {SpriteImage} from "../../../src/engine/rendering/2d";
import {OPAQUE_ALPHA, RGBA_BYTES_PER_PIXEL} from "../../../src/backends/pixels";
import {TurningArt} from "../../../demo/swarm/scripts/looks/turningArt";
import {ONE_BOMB, SPAWN_AND_ACT_FRAMES, SWARMER_PREFAB_SUFFIX} from "./testConstants";
import {SwarmDriver} from "./driver";

function commonestOpaqueRgb(image: SpriteImage): number | undefined {
    const counts = new Map<number, number>();
    for (let i = 0; i < image.rgba.length; i += RGBA_BYTES_PER_PIXEL) {
        const [red, green, blue, alpha] = image.rgba.subarray(i, i + RGBA_BYTES_PER_PIXEL);
        if (alpha !== OPAQUE_ALPHA) continue;
        const rgb = red << RED_SHIFT | green << GREEN_SHIFT | blue;
        counts.set(rgb, (counts.get(rgb) ?? 0) + 1);
    }
    return [...counts].sort(([, a], [, b]) => b - a)[0]?.[0];
}

export function swarmerColorOf(world: DebugWorld): number {
    const swarmer = enemyPrefabEndingWith(world.resources.get(SwarmConfig), SWARMER_PREFAB_SUFFIX);
    const frame = world.resources.get(PrefabSpawner).templateOf(swarmer).rootComponentDefaults(TurningArt)?.animation?.clips[0].frames[0];
    const rgb = frame === undefined ? undefined : commonestOpaqueRgb(frame);
    if (rgb === undefined) throw new Error(`${SWARMER_PREFAB_SUFFIX} has no turning art with an opaque colour`);
    return rgb;
}

export function enemyPrefabEndingWith(config: SwarmConfig, suffix: string): PrefabAsset {
    const prefab = config.waves.enemies.find(enemy => enemy.prefab?.sourcePath.endsWith(suffix))?.prefab;
    if (prefab === undefined) throw new Error(`SwarmConfig lists no ${suffix}`);
    return prefab;
}

export function spawnAt(world: DebugWorld, prefab: PrefabAsset | undefined, x: number, y: number): SpawnedPrefab {
    if (prefab === undefined) throw new Error("the test needs a prefab to spawn");
    const spawned = world.resources.get(PrefabSpawner).spawn(commandBufferOf(world), prefab);
    const position = spawned.rootComponent(LocalPosition);
    position.x = x;
    position.y = y;
    return spawned;
}

interface ShownEnemy {
    readonly enemy: Enemy;
    readonly sprite: Sprite;
    readonly x: number;
    readonly y: number;
}

export function enemyMatching(world: DebugWorld, matches: (enemy: Enemy) => boolean): ShownEnemy | undefined {
    let found: ShownEnemy | undefined;
    const query = new EntityQuery(world, [Enemy, Sprite, LocalPosition]);
    query.stream({read: {position: LocalPosition}, write: {enemy: Enemy, sprite: Sprite}}).forEach(({enemy, sprite, position}) => {
        if (found === undefined && enemy.hitPoints > 0 && matches(enemy)) found = {enemy, sprite, x: position.x, y: position.y};
    });
    query.dispose();
    return found;
}

export function liveHitPoints(world: DebugWorld): number[] {
    const hitPoints: number[] = [];
    const query = new EntityQuery(world, [Enemy]);
    query.stream({read: {enemy: Enemy}}).forEach(({enemy}) => {
        if (enemy.hitPoints > 0) hitPoints.push(enemy.hitPoints);
    });
    query.dispose();
    return hitPoints.sort((a, b) => a - b);
}

export function bombAndStep(driver: SwarmDriver): void {
    driver.state.bombs = ONE_BOMB;
    driver.tap(Key.Space);
    driver.step();
}

export function clearField(driver: SwarmDriver): void {
    bombAndStep(driver);
    bombAndStep(driver);
    driver.step(SPAWN_AND_ACT_FRAMES);
}

export function shootEnemyAt(world: DebugWorld, config: SwarmConfig, target: ShownEnemy, damage: number): void {
    spawnAt(world, config.weapon.bullet, target.x, target.y).rootComponent(Bullet).remainingDamage = damage;
}

export function phaseOf(state: SwarmState): SwarmPhase {
    return state.phase;
}

export interface ShownBoss {
    readonly entity: Entity;
    readonly boss: Boss;
    readonly enemy: Enemy;
    readonly sprite: Sprite;
    readonly x: number;
    readonly y: number;
}

export function liveBosses(world: DebugWorld): ShownBoss[] {
    const found: ShownBoss[] = [];
    const query = new EntityQuery(world, [Boss, Enemy, Sprite, LocalPosition]);
    query.stream({read: {position: LocalPosition}, write: {boss: Boss, enemy: Enemy, sprite: Sprite}}, {includeEntity: true}).forEach(({entity, boss, enemy, sprite, position}) => {
        if (enemy.hitPoints > 0) found.push({entity, boss, enemy, sprite, x: position.x, y: position.y});
    });
    query.dispose();
    return found;
}

export function countOf(world: DebugWorld, type: ComponentCtor<Component>): number {
    const query = new EntityQuery(world, [type]);
    const count = query.enabledEntityCount();
    query.dispose();
    return count;
}

export function destroyEnemies(world: DebugWorld, spareBosses: boolean): void {
    const buffer = commandBufferOf(world);
    const enemies = spareBosses ? new EntityQuery(world, [Enemy], [Boss]) : new EntityQuery(world, [Enemy]);
    enemies.stream({read: {enemy: Enemy}}, {includeEntity: true}).forEach(({entity}) => buffer.destroyEntity(entity));
    enemies.dispose();
    const shots = new EntityQuery(world, [EnemyShot]);
    shots.stream({read: {shot: EnemyShot}}, {includeEntity: true}).forEach(({entity}) => buffer.destroyEntity(entity));
    shots.dispose();
}

export function positionsOf(world: DebugWorld, type: ComponentCtor<Component>): string[] {
    const positions: string[] = [];
    const query = new EntityQuery(world, [type, LocalPosition]);
    query.stream({read: {position: LocalPosition}}).forEach(({position}) => positions.push(`${position.x},${position.y}`));
    query.dispose();
    return positions.sort();
}
