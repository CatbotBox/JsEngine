import {createSystems} from "../../src/engine/core";
import {FULL_TURN_RAD, Random} from "../../src/engine/math";
import {ANGULAR_MOTION_SYSTEMS, AngularVelocity, MotionSystem, Velocity} from "../../src/engine/motion";
import {AABBCollider, BoxCollider, PHYSICS_SYSTEMS, PhysicsBody, PhysicsSettings, RIGID_BODY_SYSTEMS} from "../../src/engine/physics";
import {Sprite, SpriteImage} from "../../src/engine/rendering/2d";
import {PrefabSpawner, requirePrefab} from "../../src/engine/scene";
import {LocalPosition, LocalRotation, LocalToWorld} from "../../src/engine/translation";
import {Demo3dConfig} from "../../demo/3d/generated/resources";
import {DEMO_3D_CONFIG_FILE} from "../../demo/3d/scripts/modelCatalog";
import {ALL_BACKENDS} from "./benchOutput";
import type {BenchBackend} from "./benchOutput";
import {openDemo, openHeadlessWorld} from "./benchScene";
import type {BenchRun, BenchScene} from "./benchScene";

const HEADLESS: readonly BenchBackend[] = ["gpu"];
const SEED = 20261223;
const SETTLE_FRAMES = 60;
const OPAQUE = 255;
const RGBA_CHANNELS = 4;

const SPRITES = 5000;
const SPRITE_IMAGES = 8;
const SPRITE_PIXELS = 12;
const SPRITE_FIELD_HALF_WIDTH_UNITS = 60;
const SPRITE_FIELD_HALF_HEIGHT_UNITS = 20;
const SPRITE_UNITS_PER_SECOND = 3;

const CUBES = 2000;
const CUBE_FIELD_UNITS = 30;
const CUBE_NEAREST_Z = 20, CUBE_FARTHEST_Z = 80;
const CUBE_RADIANS_PER_SECOND = 2;
const CUBE_PREFAB_FIELD = "Demo3dConfig.models[0].prefab";

const BOXES = 500;
const BOX_HALF_UNITS = 0.5;
const PILE_SPACING_UNITS = 1.3;
const PILE_JITTER_UNITS = 0.25;
const FLOOR_HALF_UNITS = 100;
const FLOOR_HALF_THICKNESS_UNITS = 0.5;
const PILE_FALL_FRAMES = 90;
const STAYS_AWAKE = false;

function discImage(random: Random): SpriteImage {
    const rgba = new Uint8Array(SPRITE_PIXELS * SPRITE_PIXELS * RGBA_CHANNELS), radius = SPRITE_PIXELS / 2;
    const color = [random.next() * OPAQUE, random.next() * OPAQUE, random.next() * OPAQUE];
    for (let y = 0; y < SPRITE_PIXELS; y++) {
        for (let x = 0; x < SPRITE_PIXELS; x++) {
            const covered = Math.hypot(x + 0.5 - radius, y + 0.5 - radius) < radius;
            rgba.set([...color, covered ? OPAQUE : 0], (y * SPRITE_PIXELS + x) * RGBA_CHANNELS);
        }
    }
    return SpriteImage.fromPixels(SPRITE_PIXELS, SPRITE_PIXELS, rgba, SPRITE_PIXELS);
}

async function startSprites(backend: BenchBackend, count: number = SPRITES): Promise<BenchRun> {
    const game = await openDemo({demo: "2d", backend}), random = new Random(SEED), images = Array.from({length: SPRITE_IMAGES}, () => discImage(random));
    game.world.getOrCreateSystem(MotionSystem);
    for (let n = 0; n < count; n++) {
        const angle = random.between(0, FULL_TURN_RAD), velocity = new Velocity();
        velocity.xUnitsPerSecond = Math.cos(angle) * SPRITE_UNITS_PER_SECOND;
        velocity.yUnitsPerSecond = Math.sin(angle) * SPRITE_UNITS_PER_SECOND;
        game.world.entityManager.createEntity("sprite", [
            new LocalPosition(random.between(-SPRITE_FIELD_HALF_WIDTH_UNITS, SPRITE_FIELD_HALF_WIDTH_UNITS), random.between(-SPRITE_FIELD_HALF_HEIGHT_UNITS, SPRITE_FIELD_HALF_HEIGHT_UNITS), 0),
            new LocalToWorld(), velocity, new Sprite(images[n % images.length]),
        ]);
    }
    await game.run(SETTLE_FRAMES);
    return {game};
}

async function startCubes(backend: BenchBackend, count: number = CUBES): Promise<BenchRun> {
    const game = await openDemo({demo: "3d", backend}), random = new Random(SEED), entities = game.world.entityManager;
    const cube = requirePrefab(game.world.resources.get(Demo3dConfig).models[0].prefab, CUBE_PREFAB_FIELD, DEMO_3D_CONFIG_FILE);
    for (let n = 0; n < count; n++) {
        const {root} = game.world.resources.get(PrefabSpawner).spawn(entities, cube), position = entities.getComponent<LocalPosition>(root, LocalPosition)!, spin = new AngularVelocity();
        position.x = random.between(-CUBE_FIELD_UNITS, CUBE_FIELD_UNITS);
        position.y = random.between(-CUBE_FIELD_UNITS, CUBE_FIELD_UNITS);
        position.z = random.between(CUBE_NEAREST_Z, CUBE_FARTHEST_Z);
        spin.xRadiansPerSecond = random.next() * CUBE_RADIANS_PER_SECOND;
        spin.yRadiansPerSecond = random.next() * CUBE_RADIANS_PER_SECOND;
        entities.addComponent(root, spin);
    }
    await game.run(SETTLE_FRAMES);
    return {game};
}

async function startPile(_backend: BenchBackend, count: number = BOXES): Promise<BenchRun> {
    const game = openHeadlessWorld(), {world} = game, random = new Random(SEED), side = Math.ceil(Math.cbrt(count));
    world.getOrCreateSystem(MotionSystem);
    createSystems(world, ANGULAR_MOTION_SYSTEMS);
    createSystems(world, PHYSICS_SYSTEMS);
    createSystems(world, RIGID_BODY_SYSTEMS);
    world.resources.getOrCreate(PhysicsSettings).sleepingEnabled = STAYS_AWAKE;
    world.entityManager.createEntity("floor", [new LocalPosition(0, -FLOOR_HALF_THICKNESS_UNITS, 0), new AABBCollider(FLOOR_HALF_UNITS, FLOOR_HALF_THICKNESS_UNITS, FLOOR_HALF_UNITS)]);
    const placed = (step: number): number => (step - side / 2) * PILE_SPACING_UNITS + random.between(-PILE_JITTER_UNITS, PILE_JITTER_UNITS);
    for (let n = 0; n < count; n++) {
        const level = Math.floor(n / (side * side));
        world.entityManager.createEntity("box", [
            new LocalPosition(placed(n % side), BOX_HALF_UNITS + level * PILE_SPACING_UNITS, placed(Math.floor(n / side) % side)), new LocalRotation(), new LocalToWorld(),
            new BoxCollider(BOX_HALF_UNITS, BOX_HALF_UNITS, BOX_HALF_UNITS), new Velocity(), new AngularVelocity(), new PhysicsBody(),
        ]);
    }
    await game.run(PILE_FALL_FRAMES);
    return {game};
}

export const CROWD_SCENES: readonly BenchScene[] = [
    {name: "moving sprites", backends: ALL_BACKENDS, crowd: SPRITES, start: startSprites},
    {name: "spinning cubes", backends: ALL_BACKENDS, crowd: CUBES, start: startCubes},
    {name: "physics pile", backends: HEADLESS, crowd: BOXES, start: startPile},
];
