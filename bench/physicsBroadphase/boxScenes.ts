import {BouncingScene, MoverList} from "./bouncingScene";
import {ColliderSet} from "./colliderSet";
import {between, seededRandom} from "./random";
import type {Random} from "./random";
import type {SceneSpec} from "./scenes";

const HALF = 0.5;
const VOLUME_SCALE_EXPONENT = 1 / 3;
const MIN_SPEED_UNITS_PER_SECOND = 10, MAX_SPEED_UNITS_PER_SECOND = 50;

const MIXED_WORLD_UNITS = 400;
const MIXED_SPHERES = 10_000, MIXED_MIN_RADIUS_UNITS = 0.5, MIXED_MAX_RADIUS_UNITS = 2;
const MIXED_BOXES = 200, MIXED_MIN_HALF_EXTENT_UNITS = 5, MIXED_MAX_HALF_EXTENT_UNITS = 50;
const HUGE_BOX_NORMALS = [[0, -1, 0], [-1, 0, 0], [1, 0, 0], [0, 0, -1]];
const HUGE_HALF_THICKNESS_UNITS = 1;
const MIXED_SEED = 0x313d;

const STILL_WORLD_UNITS = 600;
const STILL_ITEMS = 20_000, STILL_MIN_SIZE_UNITS = 0.5, STILL_MAX_SIZE_UNITS = 4;
const STILL_MOVING_FRACTION = 0.1;
const SPHERE_EVERY = 2;
const STILL_SEED = 0x5711;

function positionIn(random: Random, half: number): number {
    return between(random, -half, half);
}

function hugeBoxHalf(normal: number, half: number): number {
    return normal === 0 ? half : HUGE_HALF_THICKNESS_UNITS;
}

function mixedSizes(scale: number): BouncingScene {
    const random = seededRandom(MIXED_SEED), set = new ColliderSet(), movers = new MoverList();
    const half = MIXED_WORLD_UNITS * HALF * Math.pow(scale, VOLUME_SCALE_EXPONENT);
    for (let i = Math.round(MIXED_SPHERES * scale); i > 0; i--) {
        const radius = between(random, MIXED_MIN_RADIUS_UNITS, MIXED_MAX_RADIUS_UNITS);
        const item = set.addSphere(positionIn(random, half), positionIn(random, half), positionIn(random, half), radius);
        movers.add(random, item, MIN_SPEED_UNITS_PER_SECOND, MAX_SPEED_UNITS_PER_SECOND);
    }
    for (let i = Math.round(MIXED_BOXES * scale); i > 0; i--) {
        set.addAabb(positionIn(random, half), positionIn(random, half), positionIn(random, half),
            between(random, MIXED_MIN_HALF_EXTENT_UNITS, MIXED_MAX_HALF_EXTENT_UNITS),
            between(random, MIXED_MIN_HALF_EXTENT_UNITS, MIXED_MAX_HALF_EXTENT_UNITS),
            between(random, MIXED_MIN_HALF_EXTENT_UNITS, MIXED_MAX_HALF_EXTENT_UNITS));
    }
    for (const [nx, ny, nz] of HUGE_BOX_NORMALS) {
        set.addAabb(nx * half, ny * half, nz * half, hugeBoxHalf(nx, half), hugeBoxHalf(ny, half), hugeBoxHalf(nz, half));
    }
    return new BouncingScene(set, movers, half, random);
}

function mostlyStill(scale: number): BouncingScene {
    const random = seededRandom(STILL_SEED), set = new ColliderSet(), movers = new MoverList();
    const half = STILL_WORLD_UNITS * HALF * Math.pow(scale, VOLUME_SCALE_EXPONENT);
    const count = Math.round(STILL_ITEMS * scale);
    const halfSize = () => between(random, STILL_MIN_SIZE_UNITS, STILL_MAX_SIZE_UNITS) * HALF;
    for (let i = 0; i < count; i++) {
        const x = positionIn(random, half), y = positionIn(random, half), z = positionIn(random, half);
        const item = i % SPHERE_EVERY === 0 ? set.addSphere(x, y, z, halfSize()) : set.addAabb(x, y, z, halfSize(), halfSize(), halfSize());
        if (random() < STILL_MOVING_FRACTION) movers.add(random, item, MIN_SPEED_UNITS_PER_SECOND, MAX_SPEED_UNITS_PER_SECOND);
    }
    return new BouncingScene(set, movers, half, random);
}

export const MIXED_SIZES_SPEC: SceneSpec = {
    name: "mixed sizes",
    fullItemCount: MIXED_SPHERES + MIXED_BOXES + HUGE_BOX_NORMALS.length,
    enemyGridArenaOrNull: null,
    create: mixedSizes,
};

export const MOSTLY_STILL_SPEC: SceneSpec = {
    name: "mostly still",
    fullItemCount: STILL_ITEMS,
    enemyGridArenaOrNull: null,
    create: mostlyStill,
};
