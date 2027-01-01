import type {Entity, EntityCommandBuffer, World} from "@jsengine/engine/core";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition, LocalToWorld, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y} from "@jsengine/engine/translation";
import {Lifetime} from "@jsengine/engine/motion";
import {asFloat32Array} from "@jsengine/engine/math";
import {ticksPerSnapshotOf} from "@jsengine/engine/network";
import {particlesOf} from "@jsengine/engine/particles";
import {Enemy, EnemyShot} from "../enemies/enemyComponents";
import {HIDDEN_OPACITY} from "../componentConventions";
import {SwarmConfig} from "../../generated/resources";
import {isServerHost, presentsEffects, simulationStepMs} from "../session";
import {splitIfSplitter} from "../enemies/enemySpawning";
import {HitFlashes} from "../fx/hitFlashes";
import {presentDefeatIfBoss} from "../bosses/bossDefeat";
import {debrisTintOf} from "../looks/turningArt";

const DEFEATED_HIT_POINTS = 0;
const EXPIRY_MARGIN_TICKS = 1;
const NO_ARMOUR = 0;
const SHIP_PLANE_Z = 0;

export function liveEnemyOf(world: World, entity: Entity): Enemy | undefined {
    const enemy = world.entityManager.getComponent<Enemy>(entity, Enemy);
    return enemy !== undefined && enemy.hitPoints > 0 ? enemy : undefined;
}

function spriteOf(world: World, entity: Entity): Sprite | undefined {
    return world.entityManager.getComponent<Sprite>(entity, Sprite);
}

function explodeAt(world: World, entity: Entity): void {
    const localToWorld = world.entityManager.getComponent<LocalToWorld>(entity, LocalToWorld);
    if (localToWorld === undefined) return;
    const matrix = asFloat32Array(localToWorld.matrix);
    particlesOf(world).burst(world.resources.get(SwarmConfig).effects.enemyExplosion, matrix[MAT4_TRANSLATION_X], matrix[MAT4_TRANSLATION_Y], SHIP_PLANE_Z, {color: debrisTintOf(world, entity)});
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

export function woundEnemy(world: World, entity: Entity, enemy: Enemy): void {
    const sprite = spriteOf(world, entity);
    if (sprite === undefined) return;
    if (!presentsEffects(world)) {
        sprite.tint = enemy.woundedTint;
        return;
    }
    world.resources.getOrCreate(HitFlashes).flash(entity, sprite, world.resources.get(SwarmConfig).feel.hitFlashMs);
}

export function removeEnemy(buffer: EntityCommandBuffer, world: World, entity: Entity, enemy: Enemy): void {
    defeatAndHideNow(world, entity, enemy);
    splitAt(buffer, world, entity);
    if (presentsEffects(world)) presentDefeatIfBoss(buffer, world, entity);
    if (isServerHost(world)) {
        expireAfterNextSnapshot(buffer, world, entity);
        return;
    }
    explodeAt(world, entity);
    buffer.destroyEntity(entity);
}

export function spendShot(buffer: EntityCommandBuffer, world: World, entity: Entity): boolean {
    const shot = world.entityManager.getComponent<EnemyShot>(entity, EnemyShot);
    if (shot === undefined || shot.spent) return false;
    shot.spent = true;
    buffer.destroyEntity(entity);
    return true;
}

export function armourOf(enemy: Enemy): number {
    return Math.max(NO_ARMOUR, enemy.armour);
}
