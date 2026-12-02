import {PLOC_WINDOW_RADIUS, REBUILD_AREA_FACTOR, SPAWN_REBUILD_SHARE} from "../../src/engine/physics/bvh/clusteredBvh";
import type {Broadphase} from "./broadphase";
import {ClusteredBvh} from "./clusteredBvh";
import {EcsPhysics} from "./ecsPhysics";
import {EnemyGridAdapter} from "./enemyGridAdapter";
import type {SceneSpec} from "./scenes";

const SWEEP_WINDOW_RADII = [4, 8, 16];
const SWEEP_REBUILD_AREA_FACTORS = [1.25, 1.5, 2];

export function contendersFor(spec: SceneSpec): Broadphase[] {
    const contenders: Broadphase[] = [];
    const arena = spec.enemyGridArenaOrNull;
    if (arena !== null) contenders.push(new EnemyGridAdapter(arena.widthUnits, arena.heightUnits));
    contenders.push(new ClusteredBvh(PLOC_WINDOW_RADIUS, REBUILD_AREA_FACTOR, SPAWN_REBUILD_SHARE), new EcsPhysics());
    return contenders;
}

export function bvhSweepContenders(): Broadphase[] {
    return SWEEP_WINDOW_RADII.flatMap(radius => SWEEP_REBUILD_AREA_FACTORS.map(factor =>
        new ClusteredBvh(radius, factor, SPAWN_REBUILD_SHARE, `BVH w${radius} x${factor}`)));
}
