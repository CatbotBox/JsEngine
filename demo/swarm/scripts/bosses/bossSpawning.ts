import type {EntityCommandBuffer, World} from "@jsengine/engine/core";
import {SphereCollider} from "@jsengine/engine/physics";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import type {SpawnedPrefab} from "@jsengine/engine/scene";
import {FULL_TURN_RAD} from "@jsengine/engine/math";
import {Boss, HiveQueen, Juggernaut, JuggernautAction, TwinLancer} from "./bossComponents";
import {Enemy} from "../enemies/enemyComponents";
import {BossKind, SwarmConfig} from "../../generated/resources";
import {bossHitPointsScaleOf, SwarmArena} from "../arena/arena";
import {teamLoadoutOf} from "../augments/shipLoadouts";
import {SWARM_CONFIG_FILE} from "../session";
import {difficultyOf, scaledHitPoints} from "../flow/runOptions";
import {waveBossHitPointsScaleOf} from "../waves/teamScaling";
import {arenaLimitOf, lancerOrbitRadiusUnits} from "./bossActions";
import {bodiesOf, bossCycleAt, bossHitPointsAt, bossKindAt, bossStatsOf} from "./bossWaves";

const NO_RADIUS = 0;
const ARENA_CENTRE = 0;
const LANCER_START_RAD = 0;

function prefabFieldOf(kind: BossKind): string {
    return `SwarmConfig.bosses.${kind}.stats.prefab`;
}

function placeAtTopEdge(position: LocalPosition, arena: SwarmArena, radiusUnits: number): void {
    position.x = ARENA_CENTRE;
    position.y = -arenaLimitOf(arena.halfHeightUnits, radiusUnits);
}

function prepareBody(world: World, spawned: SpawnedPrefab, kind: BossKind, body: number, bodies: number, radiusUnits: number): void {
    const bosses = world.resources.get(SwarmConfig).bosses, arena = world.resources.get(SwarmArena), position = spawned.rootComponent(LocalPosition);
    switch (kind) {
        case BossKind.HiveQueen: {
            const queen = spawned.rootComponent(HiveQueen);
            queen.broodCooldownMs = bosses.hiveQueen.broodIntervalMs;
            queen.ringCooldownMs = bosses.hiveQueen.ringIntervalMs * arena.patternTimeScale;
            placeAtTopEdge(position, arena, radiusUnits);
            return;
        }
        case BossKind.Juggernaut: {
            const juggernaut = spawned.rootComponent(Juggernaut);
            juggernaut.action = JuggernautAction.Advancing;
            juggernaut.actionRemainingMs = bosses.juggernaut.advanceMs * arena.patternTimeScale;
            placeAtTopEdge(position, arena, radiusUnits);
            return;
        }
        case BossKind.TwinLancers: {
            const lancers = bosses.twinLancers, lancer = spawned.rootComponent(TwinLancer), volleyIntervalMs = lancers.volleyIntervalMs * arena.patternTimeScale;
            lancer.orbitOffsetRad = body * FULL_TURN_RAD / bodies;
            lancer.orbitRad = LANCER_START_RAD;
            lancer.volleyCooldownMs = volleyIntervalMs + body * volleyIntervalMs / bodies;
            const orbit = lancerOrbitRadiusUnits(arena, lancers, radiusUnits);
            position.x = Math.cos(lancer.orbitRad + lancer.orbitOffsetRad) * orbit;
            position.y = Math.sin(lancer.orbitRad + lancer.orbitOffsetRad) * orbit;
            return;
        }
    }
}

export function spawnBoss(world: World, buffer: EntityCommandBuffer, wave: number): void {
    const bosses = world.resources.get(SwarmConfig).bosses;
    const kind = bossKindAt(bosses, wave), stats = bossStatsOf(bosses, kind), bodies = bodiesOf(kind);
    const template = world.resources.get(PrefabSpawner).templateOf(requirePrefab(stats.prefab, prefabFieldOf(kind), SWARM_CONFIG_FILE));
    const arena = world.resources.get(SwarmArena);
    const unscaledHitPoints = bossHitPointsAt(stats, bossCycleAt(bosses, wave)) * bossHitPointsScaleOf(arena, stats) * waveBossHitPointsScaleOf(world);
    const hitPoints = scaledHitPoints(unscaledHitPoints, difficultyOf(world).bossHitPointsMultiplier);
    const speed = stats.speedUnitsPerSecond * teamLoadoutOf(world).enemySpeedMultiplier * arena.patternScale;
    const radius = template.rootComponentDefaults(SphereCollider)?.radiusUnits ?? NO_RADIUS;
    for (let body = 0; body < bodies; body++) {
        const spawned = template.spawn(buffer);
        const enemy = spawned.rootComponent(Enemy);
        enemy.hitPoints = hitPoints;
        enemy.points = stats.points;
        enemy.armour = stats.armour;
        enemy.speedUnitsPerSecond = speed;
        enemy.woundedTint = stats.tint;
        const boss = spawned.rootComponent(Boss);
        boss.kind = kind;
        boss.maxHitPoints = hitPoints * bodies;
        spawned.rootComponent(Sprite).tint = stats.tint;
        prepareBody(world, spawned, kind, body, bodies, radius);
    }
}
