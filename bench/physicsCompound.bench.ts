import * as os from "node:os";
import {writeFileSync} from "node:fs";
import {join} from "node:path";
import {formatMs, median} from "./_harness";
import {seededRandom, between} from "./physicsBroadphase/random";
import type {Random} from "./physicsBroadphase/random";
import {createSystems} from "../src/engine/core/createSystems";
import type {Entity} from "../src/engine/core/entity";
import {EntityQuery} from "../src/engine/core/entityQuery";
import type {ColumnSpan} from "../src/engine/core/entityQueryStream";
import {System} from "../src/engine/core/system";
import {World} from "../src/engine/core/world";
import {MAT4_FLOATS_SHIFT, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y, MAT4_TRANSLATION_Z} from "../src/engine/math/mat4Layout";
import {Quaternions} from "../src/engine/math/quaternions";
import {Vec} from "../src/engine/math/types/vec";
import {ANGULAR_MOTION_SYSTEMS} from "../src/engine/motion/angularMotionSystem";
import {AngularVelocity} from "../src/engine/motion/angularVelocity";
import {MotionSystem} from "../src/engine/motion/motionSystem";
import {Velocity} from "../src/engine/motion/velocity";
import {AABBCollider} from "../src/engine/physics/aabbCollider";
import {BodyMotionType} from "../src/engine/physics/bodyMotionType";
import {BoxCollider} from "../src/engine/physics/boxCollider";
import {BroadphaseSystem} from "../src/engine/physics/broadphaseSystem";
import {ContactEvents} from "../src/engine/physics/contactEvents";
import {ContactSolverSystem} from "../src/engine/physics/contactSolverSystem";
import {installPartTrees, NO_PART_TREES} from "../src/engine/physics/ownerPartTrees";
import {PhysicsBody} from "../src/engine/physics/physicsBody";
import {PhysicsCasts} from "../src/engine/physics/physicsCasts";
import {PhysicsSettings} from "../src/engine/physics/physicsSettings";
import {PhysicsSystemGroup} from "../src/engine/physics/physicsSystemGroup";
import {PHYSICS_SYSTEMS} from "../src/engine/physics/physicsSystems";
import {PhysicsWorld} from "../src/engine/physics/physicsWorld";
import {RIGID_BODY_SYSTEMS} from "../src/engine/physics/rigidBodySystems";
import {SphereCollider} from "../src/engine/physics/sphereCollider";
import {MemoryPlatform} from "../src/engine/testing/memoryPlatform";
import {LocalPosition} from "../src/engine/translation/localPosition";
import {LocalRotation} from "../src/engine/translation/localRotation";
import {LocalToWorld} from "../src/engine/translation/localToWorld";
import {Parent} from "../src/engine/translation/parent";

const TICKS_PER_SECOND = 60;
const STEP_MS = 1000 / TICKS_PER_SECOND;
const DEFAULT_ROUNDS = 7;
const TICKS_PER_ROUND = 30;
const PART_COUNTS: readonly number[] = [8, 32, 128, 512];
const SMALL_COMPOUND_PART_COUNTS: readonly number[] = [4, 8, 12, 16, 32];
const MIN_PARTS_SWEEP: readonly number[] = [4, 8, 12, 16, 32];
const SCENE_SEED = 7331;
const ARENA_RADIUS_UNITS = 50, ARENA_MARGIN_UNITS = 10;
const WALL_HALF_HEIGHT_UNITS = 1, WALL_HALF_THICKNESS_UNITS = 0.5, WALL_OVERLAP_UNITS = 0.05;
const SPHERES = 1000, SPHERE_RADIUS_UNITS = 0.5, MIN_SPEED_UNITS_PER_SECOND = 2, MAX_SPEED_UNITS_PER_SECOND = 6, FLIP_TICKS = 60;
const RAYS = 100, RAY_REACH_FACTOR = 4;
const QUERY_RADIUS_UNITS = 1;
const FLOOR_LENGTH_UNITS = 1024, FLOOR_HALF_DEPTH_UNITS = 4, FLOOR_HALF_THICKNESS_UNITS = 0.5;
const RESTING_BOXES = 400, BOX_HALF_UNITS = 0.5;
const SLOP_UNITS = new PhysicsSettings().contactSlopUnits;
const RESTING_Y = BOX_HALF_UNITS - SLOP_UNITS;
const ROCK_GRID_SIDE = 18, ROCK_SPACING_UNITS = 5.5, ROCK_RADIUS_UNITS = 2, ROCK_HALF_THICKNESS_UNITS = 0.3;
const SETTLE_TICKS = 30, RESTING_SETTLE_TICKS = 60;
const FULL_TURN_RADIANS = 2 * Math.PI, QUARTER_TURN_RADIANS = Math.PI / 2, EIGHTH_TURN_RADIANS = Math.PI / 4;
const Y_AXIS = Vec.alloc3(0, 1, 0);
const OUTPUT_FILE = join(__dirname, "physicsCompound.out.txt");
const MS_PER_SECOND = 1000;
const SECONDS_DECIMALS = 1;
const NAME_COLUMN = 36, CONTENDER_COLUMN = 14, CHECK_COLUMN = 14;
const NOT_MEASURED = -1;

interface Timers {
    group: number;
    broadphase: number;
    solver: number;
    contacts: number;
    solve: number;
    pairs: number;
    events: number;
    overlaps: number;
    rays: number;
}

type TimerName = keyof Timers;

interface Contender {
    readonly name: string;
    configure(world: World): void;
}

interface Built {
    readonly world: World;
    readonly timers: Timers;
    readonly measure: (timers: Timers) => number;
}

interface Scene {
    readonly name: string;
    readonly partCounts: readonly number[];
    readonly columns: readonly TimerName[];
    readonly settleTicks: number;
    build(world: World, parts: number, random: Random): (timers: Timers) => number;
}

interface Row {
    readonly scene: string;
    readonly contender: string;
    readonly medians: ReadonlyMap<TimerName, number>;
    readonly total: number;
    readonly check: number;
}

class FixedStepMotionSystem extends MotionSystem {
    protected override stepMs(): number {
        return STEP_MS;
    }
}

class SphereEventsSystem extends System {
    public readonly events = new ContactEvents(this, [SphereCollider]);

    onUpdate(): void {
    }
}

class CasterSystem extends System {
    public readonly casts = new PhysicsCasts(this);

    onUpdate(): void {
    }
}

function treesFrom(minParts: number, name: string = `trees >= ${minParts}`): Contender {
    return {name, configure: world => installPartTrees(world.resources.getOrCreate(PhysicsWorld).latestSnapshot).minParts = minParts};
}

const CONTENDERS: readonly Contender[] = [treesFrom(NO_PART_TREES, "linear"), ...MIN_PARTS_SWEEP.map(minParts => treesFrom(minParts))];

function emptyTimers(): Timers {
    return {group: 0, broadphase: 0, solver: 0, contacts: 0, solve: 0, pairs: 0, events: 0, overlaps: 0, rays: 0};
}

function timeCalls<T extends object>(target: T, method: keyof T & string, add: (ms: number) => void): void {
    const original = (target[method] as (...args: unknown[]) => unknown).bind(target);
    (target as Record<string, unknown>)[method] = (...args: unknown[]) => {
        const started = performance.now();
        const result = original(...args);
        add(performance.now() - started);
        return result;
    };
}

function newWorld(): World {
    const world = new World({platform: new MemoryPlatform()});
    world.getOrCreateSystem(FixedStepMotionSystem);
    createSystems(world, ANGULAR_MOTION_SYSTEMS);
    createSystems(world, PHYSICS_SYSTEMS);
    createSystems(world, RIGID_BODY_SYSTEMS);
    return world;
}

function rotationAboutY(radians: number): LocalRotation {
    const rotation = new LocalRotation();
    rotation.xyzw = Quaternions.qFromAxisAngle(Y_AXIS, radians);
    return rotation;
}

function spawnStaticRoot(world: World, name: string): Entity {
    return world.entityManager.createEntity(name, [new LocalPosition(), new LocalToWorld(), new PhysicsBody(BodyMotionType.Static)]);
}

function spawnWallPart(world: World, root: Entity, x: number, z: number, halfLength: number, turnRadians: number): void {
    world.entityManager.createEntity("wall part", [new LocalPosition(x, 0, z), rotationAboutY(turnRadians), new LocalToWorld(),
        new BoxCollider(halfLength + WALL_OVERLAP_UNITS, WALL_HALF_HEIGHT_UNITS, WALL_HALF_THICKNESS_UNITS), new Parent(root)]);
}

function spawnRing(world: World, parts: number, centreX: number, centreZ: number, radius: number, halfThickness: number): void {
    const root = spawnStaticRoot(world, "ring"), halfChord = radius * Math.sin(Math.PI / parts);
    for (let k = 0; k < parts; k++) {
        const angle = FULL_TURN_RADIANS * (k + 0.5) / parts;
        world.entityManager.createEntity("ring part", [new LocalPosition(centreX + radius * Math.cos(angle), 0, centreZ + radius * Math.sin(angle)),
            rotationAboutY(-angle - QUARTER_TURN_RADIANS), new LocalToWorld(),
            new BoxCollider(halfChord + WALL_OVERLAP_UNITS, WALL_HALF_HEIGHT_UNITS, halfThickness), new Parent(root)]);
    }
}

function spawnDiagonal(world: World, parts: number, name: string, fromX: number, fromZ: number, toX: number, toZ: number): void {
    const root = spawnStaticRoot(world, name), length = Math.hypot(toX - fromX, toZ - fromZ), turn = -Math.atan2(toZ - fromZ, toX - fromX);
    for (let k = 0; k < parts; k++) {
        const t = (k + 0.5) / parts;
        spawnWallPart(world, root, fromX + (toX - fromX) * t, fromZ + (toZ - fromZ) * t, length / parts / 2, turn);
    }
}

function spawnMovingSpheres(world: World, random: Random): void {
    const reach = ARENA_RADIUS_UNITS + ARENA_MARGIN_UNITS;
    for (let k = 0; k < SPHERES; k++) {
        const angle = random() * FULL_TURN_RADIANS, speed = between(random, MIN_SPEED_UNITS_PER_SECOND, MAX_SPEED_UNITS_PER_SECOND), velocity = new Velocity();
        velocity.xUnitsPerSecond = speed * Math.cos(angle);
        velocity.zUnitsPerSecond = speed * Math.sin(angle);
        world.entityManager.createEntity("sphere", [new LocalPosition(between(random, -reach, reach), 0, between(random, -reach, reach)), new LocalToWorld(),
            new SphereCollider(SPHERE_RADIUS_UNITS), velocity]);
    }
}

class SphereField {
    private readonly spheres: EntityQuery<[typeof SphereCollider, typeof LocalToWorld]>;
    private readonly velocities: EntityQuery<[typeof SphereCollider, typeof Velocity]>;
    private readonly physics: PhysicsWorld;
    private readonly events: ContactEvents;
    private readonly casts: PhysicsCasts;
    private readonly origins = Array.from({length: RAYS}, () => Vec.alloc3());
    private readonly directions = Array.from({length: RAYS}, () => Vec.alloc3());
    private positions = new Float64Array(SPHERES * 3);
    private positionCount = 0;
    private ticks = 0;

    public constructor(private readonly world: World, random: Random, private readonly measureEvents: boolean) {
        this.spheres = new EntityQuery(world, [SphereCollider, LocalToWorld]);
        this.velocities = new EntityQuery(world, [SphereCollider, Velocity]);
        this.physics = world.resources.getOrCreate(PhysicsWorld);
        this.events = world.getOrCreateSystem(SphereEventsSystem).events;
        this.casts = world.getOrCreateSystem(CasterSystem).casts;
        for (let k = 0; k < RAYS; k++) {
            const angle = random() * FULL_TURN_RADIANS;
            Vec.set3(this.origins[k], between(random, -ARENA_RADIUS_UNITS, ARENA_RADIUS_UNITS), 0, between(random, -ARENA_RADIUS_UNITS, ARENA_RADIUS_UNITS));
            Vec.set3(this.directions[k], Math.cos(angle), 0, Math.sin(angle));
        }
    }

    public measure(timers: Timers): number {
        if (++this.ticks % FLIP_TICKS === 0) this.velocities.stream({write: {velocity: Velocity}}).consume(({velocity}) => {
            velocity.xUnitsPerSecond = -velocity.xUnitsPerSecond;
            velocity.zUnitsPerSecond = -velocity.zUnitsPerSecond;
        });
        this.positionCount = 0;
        this.spheres.stream({read: {localToWorld: LocalToWorld}}).consumeSpans(this.readPositions);
        let check = 0, started = performance.now();
        check += this.physics.pairs().pairCount;
        timers.pairs += performance.now() - started;
        if (this.measureEvents) {
            started = performance.now();
            this.events.update();
            timers.events += performance.now() - started;
            check += this.events.stayed.count + this.events.entered.count;
        }
        started = performance.now();
        const positions = this.positions;
        for (let k = 0; k < this.positionCount; k++) check += this.physics.overlapSphere(positions[k * 3], positions[k * 3 + 1], positions[k * 3 + 2], QUERY_RADIUS_UNITS);
        timers.overlaps += performance.now() - started;
        started = performance.now();
        const reach = ARENA_RADIUS_UNITS * RAY_REACH_FACTOR, casts = this.casts;
        for (let k = 0; k < RAYS; k++) {
            if (casts.raycast(this.origins[k], this.directions[k], reach)) check += casts.hit.distanceUnits;
            check += casts.raycastAll(this.origins[k], this.directions[k], reach);
        }
        timers.rays += performance.now() - started;
        return check;
    }

    private readonly readPositions = (span: ColumnSpan<"localToWorld">): void => {
        const matrices = span.cols.localToWorld!, positions = this.positions;
        for (let i = span.start; i < span.end; i++) {
            const m = i << MAT4_FLOATS_SHIFT, o = this.positionCount++ * 3;
            positions[o] = matrices[m + MAT4_TRANSLATION_X];
            positions[o + 1] = matrices[m + MAT4_TRANSLATION_Y];
            positions[o + 2] = matrices[m + MAT4_TRANSLATION_Z];
        }
    };
}

const MEASURE_EVENTS = true;

const RING_SCENE: Scene = {
    name: "ring of N + 1000 spheres",
    partCounts: PART_COUNTS,
    columns: ["group", "broadphase", "pairs", "events", "overlaps", "rays"],
    settleTicks: SETTLE_TICKS,
    build(world, parts, random) {
        spawnRing(world, parts, 0, 0, ARENA_RADIUS_UNITS, WALL_HALF_THICKNESS_UNITS);
        spawnMovingSpheres(world, random);
        const field = new SphereField(world, random, MEASURE_EVENTS);
        return timers => field.measure(timers);
    },
};

const FLOOR_SCENE: Scene = {
    name: "400 boxes on floor of N",
    partCounts: PART_COUNTS,
    columns: ["group", "broadphase", "solver", "contacts", "solve"],
    settleTicks: RESTING_SETTLE_TICKS,
    build(world, parts) {
        const em = world.entityManager, root = spawnStaticRoot(world, "floor"), tile = FLOOR_LENGTH_UNITS / parts;
        for (let k = 0; k < parts; k++) {
            em.createEntity("tile", [new LocalPosition(-FLOOR_LENGTH_UNITS / 2 + (k + 0.5) * tile, -FLOOR_HALF_THICKNESS_UNITS, 0), new LocalToWorld(),
                new AABBCollider(tile / 2, FLOOR_HALF_THICKNESS_UNITS, FLOOR_HALF_DEPTH_UNITS), new Parent(root)]);
        }
        const spacing = FLOOR_LENGTH_UNITS / RESTING_BOXES;
        for (let k = 0; k < RESTING_BOXES; k++) {
            em.createEntity("box", [new LocalPosition(-FLOOR_LENGTH_UNITS / 2 + (k + 0.5) * spacing, RESTING_Y, 0), new LocalRotation(), new LocalToWorld(),
                new BoxCollider(BOX_HALF_UNITS, BOX_HALF_UNITS, BOX_HALF_UNITS), new Velocity(), new AngularVelocity(), new PhysicsBody()]);
        }
        const solver = world.tryGetSystem(ContactSolverSystem)!.solver;
        return () => solver.contacts.count + solver.contacts.manifolds.pointTotal;
    },
};

const CROSSING_SCENE: Scene = {
    name: "two diagonals of N crossing",
    partCounts: PART_COUNTS,
    columns: ["group", "broadphase", "pairs", "overlaps"],
    settleTicks: SETTLE_TICKS,
    build(world, parts) {
        const r = ARENA_RADIUS_UNITS;
        spawnDiagonal(world, parts, "rising", -r, -r, r, r);
        spawnDiagonal(world, parts, "falling", -r, r, r, -r);
        const physics = world.resources.getOrCreate(PhysicsWorld), owners: Entity[] = [];
        new EntityQuery(world, [PhysicsBody]).stream({}).consumeSpans(span => {
            for (let i = span.start; i < span.end; i++) owners.push(span.entities[i]);
        });
        return timers => {
            let started = performance.now(), check = physics.pairs().pairCount;
            timers.pairs += performance.now() - started;
            started = performance.now();
            for (const owner of owners) check += physics.overlapEntity(owner);
            timers.overlaps += performance.now() - started;
            return check;
        };
    },
};

const ROCKS_SCENE: Scene = {
    name: "324 rocks of N + 1000 spheres",
    partCounts: SMALL_COMPOUND_PART_COUNTS,
    columns: ["group", "broadphase", "pairs", "events", "overlaps", "rays"],
    settleTicks: SETTLE_TICKS,
    build(world, parts, random) {
        const offset = (ROCK_GRID_SIDE - 1) * ROCK_SPACING_UNITS / 2;
        for (let row = 0; row < ROCK_GRID_SIDE; row++) {
            for (let column = 0; column < ROCK_GRID_SIDE; column++) {
                const turn = random() * EIGHTH_TURN_RADIANS, x = column * ROCK_SPACING_UNITS - offset, z = row * ROCK_SPACING_UNITS - offset;
                spawnRing(world, parts, x + Math.cos(turn), z + Math.sin(turn), ROCK_RADIUS_UNITS, ROCK_HALF_THICKNESS_UNITS);
            }
        }
        spawnMovingSpheres(world, random);
        const field = new SphereField(world, random, MEASURE_EVENTS);
        return timers => field.measure(timers);
    },
};

const SCENES: readonly Scene[] = [RING_SCENE, FLOOR_SCENE, CROSSING_SCENE, ROCKS_SCENE];

function parseRounds(): number {
    const i = process.argv.indexOf("--rounds");
    if (i < 0) return DEFAULT_ROUNDS;
    const n = Number(process.argv[i + 1]);
    if (!Number.isInteger(n) || n < 1) throw new Error("--rounds expects a positive integer");
    return n;
}

function parseSceneFilter(): string | undefined {
    const i = process.argv.indexOf("--scene");
    return i < 0 ? undefined : process.argv[i + 1];
}

function runtimeLabel(): string {
    const bunVersion = (process.versions as Record<string, string | undefined>).bun;
    return bunVersion ? `bun ${bunVersion}` : `node ${process.version}`;
}

function instrument(world: World, timers: Timers): void {
    timeCalls(world.tryGetSystem(PhysicsSystemGroup)!, "update", ms => timers.group += ms);
    timeCalls(world.tryGetSystem(BroadphaseSystem)!, "update", ms => timers.broadphase += ms);
    const solverSystem = world.tryGetSystem(ContactSolverSystem)!, solver = solverSystem.solver;
    timeCalls(solverSystem, "update", ms => timers.solver += ms);
    timeCalls(solver, "findContacts", ms => timers.contacts += ms);
    timeCalls(solver, "solve", ms => timers.solve += ms);
}

function buildFor(scene: Scene, parts: number, contender: Contender): Built {
    const world = newWorld(), timers = emptyTimers();
    const measure = scene.build(world, parts, seededRandom(SCENE_SEED));
    contender.configure(world);
    instrument(world, timers);
    for (let tick = 0; tick < scene.settleTicks; tick++) {
        world.step(STEP_MS);
        measure(emptyTimers());
    }
    return {world, timers, measure};
}

function timeSceneAt(scene: Scene, parts: number, rounds: number): Row[] {
    const built = CONTENDERS.map(contender => buildFor(scene, parts, contender));
    const samples = CONTENDERS.map(() => new Map<TimerName, number[]>(scene.columns.map(column => [column, []])));
    const checks = CONTENDERS.map(() => 0);
    for (let round = 0; round < rounds; round++) {
        built.forEach(({world, timers, measure}, c) => {
            Object.assign(timers, emptyTimers());
            let check = 0;
            for (let tick = 0; tick < TICKS_PER_ROUND; tick++) {
                world.step(STEP_MS);
                check += measure(timers);
            }
            checks[c] = check;
            for (const column of scene.columns) samples[c].get(column)!.push(timers[column] / TICKS_PER_ROUND);
        });
    }
    built.forEach(({world}) => world.stop());
    return CONTENDERS.map((contender, c) => {
        const medians = new Map<TimerName, number>(scene.columns.map(column => [column, median(samples[c].get(column)!)]));
        const queryColumns = scene.columns.filter(column => column !== "broadphase" && column !== "solver" && column !== "contacts" && column !== "solve");
        const total = queryColumns.reduce((sum, column) => sum + medians.get(column)!, 0);
        return {scene: `${scene.name} N=${parts}`, contender: contender.name, medians, total, check: checks[c]};
    });
}

function sceneTable(scene: Scene, rows: readonly Row[]): string[] {
    const columns = scene.columns;
    const header = `${"scene".padEnd(NAME_COLUMN)}${"contender".padEnd(CONTENDER_COLUMN)}${columns.map(column => column.slice(0, 7).padStart(8)).join("")}   total${"check".padStart(CHECK_COLUMN)}`;
    const lines = rows.map(row => `${row.scene.padEnd(NAME_COLUMN)}${row.contender.padEnd(CONTENDER_COLUMN)}`
        + `${columns.map(column => ` ${formatMs(row.medians.get(column) ?? NOT_MEASURED)}`).join("")} ${formatMs(row.total)}`
        + `${(Number.isInteger(row.check) ? String(row.check) : row.check.toFixed(3)).padStart(CHECK_COLUMN)}`);
    return [header, ...lines];
}

function main(): void {
    const started = performance.now(), rounds = parseRounds(), filter = parseSceneFilter();
    const cpu = os.cpus()[0]?.model.trim() ?? "unknown cpu";
    const lines = [
        `physics compound bench | ${runtimeLabel()} | ${os.platform()} ${os.arch()} | ${cpu}`,
        `median ms per tick over ${rounds} rounds of ${TICKS_PER_ROUND} ticks after settling, contenders interleaved, one identically seeded world per contender`,
        "group = whole physics group; broadphase = finishGather + updateBroadphase; solver = ContactSolverSystem (contacts + solve inside);",
        `pairs = pairs(); events = ContactEvents.update() over ${SPHERES} spheres; overlaps = overlapSphere per sphere (or overlapEntity per compound);`,
        `rays = ${RAYS} raycast + ${RAYS} raycastAll across the arena; total = group + query columns; check = per-round result sum (must match across contenders)`,
        "",
    ];
    console.log(lines.join("\n"));
    const table: string[] = [];
    for (const scene of SCENES) {
        if (filter !== undefined && !scene.name.includes(filter)) continue;
        const rows: Row[] = [];
        for (const parts of scene.partCounts) {
            rows.push(...timeSceneAt(scene, parts, rounds));
            console.log(`timed ${scene.name} N=${parts}`);
        }
        table.push(...sceneTable(scene, rows), "");
    }
    const elapsed = `total bench time ${((performance.now() - started) / MS_PER_SECOND).toFixed(SECONDS_DECIMALS)} s`;
    console.log(["", ...table, elapsed].join("\n"));
    writeFileSync(OUTPUT_FILE, [...lines, ...table, elapsed, ""].join("\n"));
}

main();
