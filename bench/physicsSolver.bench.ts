import * as os from "node:os";
import {writeFileSync} from "node:fs";
import {join} from "node:path";
import {formatMs, median} from "./_harness";
import {createSystems} from "../src/engine/core/createSystems";
import type {Entity} from "../src/engine/core/entity";
import {World} from "../src/engine/core/world";
import {Vec} from "../src/engine/math/types/vec";
import {ANGULAR_MOTION_SYSTEMS} from "../src/engine/motion/angularMotionSystem";
import {AngularVelocity} from "../src/engine/motion/angularVelocity";
import {MotionSystem} from "../src/engine/motion/motionSystem";
import {Velocity} from "../src/engine/motion/velocity";
import {AABBCollider} from "../src/engine/physics/aabbCollider";
import {BoxCollider} from "../src/engine/physics/boxCollider";
import {ContactSolverSystem} from "../src/engine/physics/contactSolverSystem";
import {PhysicsBody} from "../src/engine/physics/physicsBody";
import {PhysicsSettings} from "../src/engine/physics/physicsSettings";
import {PhysicsSystemGroup} from "../src/engine/physics/physicsSystemGroup";
import {PHYSICS_SYSTEMS} from "../src/engine/physics/physicsSystems";
import {RIGID_BODY_SYSTEMS} from "../src/engine/physics/rigidBodySystems";
import type {ContactSolver} from "../src/engine/physics/solver/contactSolver";
import {MemoryPlatform} from "../src/engine/testing/memoryPlatform";
import {LocalPosition} from "../src/engine/translation/localPosition";
import {LocalRotation} from "../src/engine/translation/localRotation";
import {LocalToWorld} from "../src/engine/translation/localToWorld";

const TICKS_PER_SECOND = 60;
const STEP_MS = 1000 / TICKS_PER_SECOND;
const DEFAULT_ROUNDS = 7;
const TICKS_PER_ROUND = 60;
const HALF_UNIT = 0.5;
const FLAT_HALF_Z = 0;
const SLOP_UNITS = new PhysicsSettings().contactSlopUnits;
const RESTING_Y = HALF_UNIT - SLOP_UNITS;
const FLOOR_HALF_THICKNESS_UNITS = 0.5;
const FLOOR_MARGIN_UNITS = 10;
const GRID_SIDE = 32, GRID_BOXES = 1000, GRID_SPACING_UNITS = 2;
const ROW_SPACING_UNITS = 2;
const STACKS = 10, STACK_LEVELS = 10, STACK_SPACING_UNITS = 3, STACK_GAP_UNITS = 0.01;
const TOWER_LEVELS = 20, STAGGER_UNITS = 0.01, STAGGER_PERIOD = 3;
const RESTING_SETTLE_TICKS = 60, STACK_SETTLE_TICKS = 120;
const WAKE_DROP_GAP_UNITS = 0.5, MAX_WAKE_WAIT_TICKS = 120;
const OUTPUT_FILE = join(__dirname, "physicsSolver.out.txt");
const MS_PER_SECOND = 1000;
const SECONDS_DECIMALS = 1;
const DRIFT_DECIMALS = 3;
const NAME_COLUMN = 30, VARIANT_COLUMN = 10, COUNT_COLUMN = 10;
const KEEP_Z = false, IGNORE_Z = true;
const SLEEPING_OFF = false, SLEEPING_ON = true;
const SLEEPING_VARIANTS: readonly boolean[] = [SLEEPING_OFF, SLEEPING_ON];

interface Scene {
    readonly name: string;
    readonly ignoreZ: boolean;
    readonly settleTicks: number;
    build(world: World): Entity[];
}

interface Timers {
    tick: number;
    group: number;
    solver: number;
    contacts: number;
    solve: number;
}

interface SceneResult {
    readonly name: string;
    readonly sleepingEnabled: boolean;
    readonly bodies: number;
    readonly sleeping: number;
    readonly manifolds: number;
    readonly points: number;
    readonly tickMs: number;
    readonly groupMs: number;
    readonly solverMs: number;
    readonly contactsMs: number;
    readonly solveMs: number;
    readonly topDriftUnits: number;
}

class FixedStepMotionSystem extends MotionSystem {
    protected override stepMs(): number {
        return STEP_MS;
    }
}

function spawnFloor(world: World, halfX: number, halfZ: number): void {
    world.entityManager.createEntity("floor", [new LocalPosition(0, -FLOOR_HALF_THICKNESS_UNITS, 0), new AABBCollider(halfX, FLOOR_HALF_THICKNESS_UNITS, halfZ)]);
}

function spawnBox(world: World, x: number, y: number, z: number, halfZ: number = HALF_UNIT): Entity {
    return world.entityManager.createEntity("box", [new LocalPosition(x, y, z), new LocalRotation(), new LocalToWorld(),
        new BoxCollider(HALF_UNIT, HALF_UNIT, halfZ), new Velocity(), new AngularVelocity(), new PhysicsBody()]);
}

function stackLevelY(level: number): number {
    return HALF_UNIT + level * (2 * HALF_UNIT + STACK_GAP_UNITS) + STACK_GAP_UNITS;
}

const RESTING_GRID: Scene = {
    name: "1000 boxes resting",
    ignoreZ: KEEP_Z,
    settleTicks: RESTING_SETTLE_TICKS,
    build(world) {
        const half = GRID_SIDE * GRID_SPACING_UNITS / 2 + FLOOR_MARGIN_UNITS;
        spawnFloor(world, half, half);
        return Array.from({length: GRID_BOXES}, (_, k) => spawnBox(world,
            (k % GRID_SIDE - GRID_SIDE / 2) * GRID_SPACING_UNITS, RESTING_Y, (Math.floor(k / GRID_SIDE) - GRID_SIDE / 2) * GRID_SPACING_UNITS));
    },
};

const STACKED: Scene = {
    name: "10 stacks of 10",
    ignoreZ: KEEP_Z,
    settleTicks: STACK_SETTLE_TICKS,
    build(world) {
        spawnFloor(world, STACKS * STACK_SPACING_UNITS + FLOOR_MARGIN_UNITS, FLOOR_MARGIN_UNITS);
        const tops: Entity[] = [];
        for (let stack = 0; stack < STACKS; stack++) {
            for (let level = 0; level < STACK_LEVELS; level++) {
                const box = spawnBox(world, stack * STACK_SPACING_UNITS, stackLevelY(level), 0);
                if (level === STACK_LEVELS - 1) tops.push(box);
            }
        }
        return tops;
    },
};

const STAGGERED_TOWERS: Scene = {
    name: "10 staggered stacks of 20",
    ignoreZ: KEEP_Z,
    settleTicks: STACK_SETTLE_TICKS,
    build(world) {
        spawnFloor(world, STACKS * STACK_SPACING_UNITS + FLOOR_MARGIN_UNITS, FLOOR_MARGIN_UNITS);
        const tops: Entity[] = [];
        for (let stack = 0; stack < STACKS; stack++) {
            for (let level = 0; level < TOWER_LEVELS; level++) {
                const x = stack * STACK_SPACING_UNITS + STAGGER_UNITS * (level % STAGGER_PERIOD - 1), z = STAGGER_UNITS * ((level + 1) % STAGGER_PERIOD - 1);
                const box = spawnBox(world, x, stackLevelY(level), z);
                if (level === TOWER_LEVELS - 1) tops.push(box);
            }
        }
        return tops;
    },
};

const RESTING_ROW_2D: Scene = {
    name: "1000 boxes resting, ignoreZ",
    ignoreZ: IGNORE_Z,
    settleTicks: RESTING_SETTLE_TICKS,
    build(world) {
        spawnFloor(world, GRID_BOXES * ROW_SPACING_UNITS / 2 + FLOOR_MARGIN_UNITS, FLAT_HALF_Z);
        return Array.from({length: GRID_BOXES}, (_, k) => spawnBox(world, (k - GRID_BOXES / 2) * ROW_SPACING_UNITS, RESTING_Y, 0, FLAT_HALF_Z));
    },
};

const SCENES: readonly Scene[] = [RESTING_GRID, STACKED, STAGGERED_TOWERS, RESTING_ROW_2D];

function parseRounds(): number {
    const i = process.argv.indexOf("--rounds");
    if (i < 0) return DEFAULT_ROUNDS;
    const n = Number(process.argv[i + 1]);
    if (!Number.isInteger(n) || n < 1) throw new Error("--rounds expects a positive integer");
    return n;
}

function runtimeLabel(): string {
    const bunVersion = (process.versions as Record<string, string | undefined>).bun;
    return bunVersion ? `bun ${bunVersion}` : `node ${process.version}`;
}

function newWorld(ignoreZ: boolean, sleepingEnabled: boolean): World {
    const world = new World({platform: new MemoryPlatform()});
    world.getOrCreateSystem(FixedStepMotionSystem);
    createSystems(world, ANGULAR_MOTION_SYSTEMS);
    createSystems(world, PHYSICS_SYSTEMS);
    createSystems(world, RIGID_BODY_SYSTEMS);
    const settings = world.resources.getOrCreate(PhysicsSettings);
    settings.ignoreZ = ignoreZ;
    settings.sleepingEnabled = sleepingEnabled;
    return world;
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

function instrument(world: World, timers: Timers): ContactSolver {
    const system = world.tryGetSystem(ContactSolverSystem)!, solver = system.solver;
    timeCalls(world, "step", ms => timers.tick += ms);
    timeCalls(world.tryGetSystem(PhysicsSystemGroup)!, "update", ms => timers.group += ms);
    timeCalls(system, "update", ms => timers.solver += ms);
    timeCalls(solver, "findContacts", ms => timers.contacts += ms);
    timeCalls(solver, "solve", ms => timers.solve += ms);
    return solver;
}

function clearTimers(timers: Timers): void {
    timers.tick = timers.group = timers.solver = timers.contacts = timers.solve = 0;
}

function horizontalDrift(world: World, tops: readonly Entity[], starts: readonly number[][]): number {
    let drift = 0;
    tops.forEach((top, k) => {
        const position = world.entityManager.getComponent<LocalPosition>(top, LocalPosition)!.xyz;
        drift = Math.max(drift, Math.hypot(Vec.x(position) - starts[k][0], Vec.z(position) - starts[k][2]));
    });
    return drift;
}

function dynamicBodyCount(solver: ContactSolver): number {
    let count = 0;
    for (let slot = 0; slot < solver.bodies.slotEnd; slot++) if (solver.bodies.isDynamic(slot)) count++;
    return count;
}

function sleepingBodyCount(solver: ContactSolver): number {
    let count = 0;
    for (let slot = 0; slot < solver.bodies.slotEnd; slot++) if (solver.bodies.isSleeping(slot)) count++;
    return count;
}

function timeScene(scene: Scene, sleepingEnabled: boolean, rounds: number): SceneResult {
    const world = newWorld(scene.ignoreZ, sleepingEnabled), tracked = scene.build(world);
    const starts = tracked.map(entity => Vec.toArray(world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!.xyz));
    const timers: Timers = {tick: 0, group: 0, solver: 0, contacts: 0, solve: 0};
    const solver = instrument(world, timers);
    for (let tick = 0; tick < scene.settleTicks; tick++) world.step(STEP_MS);
    const ticks: number[] = [], group: number[] = [], whole: number[] = [], contacts: number[] = [], solve: number[] = [];
    for (let round = 0; round < rounds; round++) {
        clearTimers(timers);
        for (let tick = 0; tick < TICKS_PER_ROUND; tick++) world.step(STEP_MS);
        ticks.push(timers.tick / TICKS_PER_ROUND);
        group.push(timers.group / TICKS_PER_ROUND);
        whole.push(timers.solver / TICKS_PER_ROUND);
        contacts.push(timers.contacts / TICKS_PER_ROUND);
        solve.push(timers.solve / TICKS_PER_ROUND);
    }
    return {
        name: scene.name, sleepingEnabled, bodies: dynamicBodyCount(solver), sleeping: sleepingBodyCount(solver),
        manifolds: solver.contacts.count, points: solver.contacts.manifolds.pointTotal,
        tickMs: median(ticks), groupMs: median(group), solverMs: median(whole), contactsMs: median(contacts), solveMs: median(solve), topDriftUnits: horizontalDrift(world, tracked, starts),
    };
}

function timeWakingTick(rounds: number): SceneResult {
    const ticks: number[] = [], group: number[] = [], whole: number[] = [], contacts: number[] = [], solve: number[] = [];
    let woken = 0, manifolds = 0, points = 0, bodies = 0;
    for (let round = 0; round < rounds; round++) {
        const world = newWorld(KEEP_Z, SLEEPING_ON);
        STACKED.build(world);
        const timers: Timers = {tick: 0, group: 0, solver: 0, contacts: 0, solve: 0};
        const solver = instrument(world, timers);
        for (let tick = 0; tick < STACK_SETTLE_TICKS; tick++) world.step(STEP_MS);
        for (let stack = 0; stack < STACKS; stack++) spawnBox(world, stack * STACK_SPACING_UNITS, stackLevelY(STACK_LEVELS) + WAKE_DROP_GAP_UNITS, 0);
        for (let tick = 0; tick < MAX_WAKE_WAIT_TICKS; tick++) {
            clearTimers(timers);
            world.step(STEP_MS);
            if (solver.sleep.wokenCount === 0) continue;
            woken = solver.sleep.wokenCount;
            manifolds = solver.contacts.count;
            points = solver.contacts.manifolds.pointTotal;
            bodies = dynamicBodyCount(solver);
            ticks.push(timers.tick);
            group.push(timers.group);
            whole.push(timers.solver);
            contacts.push(timers.contacts);
            solve.push(timers.solve);
            break;
        }
    }
    if (ticks.length < rounds) throw new Error("the dropped boxes did not wake the stacks");
    return {
        name: "drop on 10 stacks, wake tick", sleepingEnabled: SLEEPING_ON, bodies, sleeping: woken, manifolds, points,
        tickMs: median(ticks), groupMs: median(group), solverMs: median(whole), contactsMs: median(contacts), solveMs: median(solve), topDriftUnits: 0,
    };
}

function resultTable(results: readonly SceneResult[]): string[] {
    const header = `${"scene".padEnd(NAME_COLUMN)}${"sleeping".padStart(VARIANT_COLUMN)}${"bodies".padStart(COUNT_COLUMN)}${"asleep".padStart(COUNT_COLUMN)}`
        + `${"manifolds".padStart(COUNT_COLUMN)}${"points".padStart(COUNT_COLUMN)}    tick   group  solver contacts   solve  max drift`;
    return [header, ...results.map(result => `${result.name.padEnd(NAME_COLUMN)}${(result.sleepingEnabled ? "on" : "off").padStart(VARIANT_COLUMN)}`
        + `${String(result.bodies).padStart(COUNT_COLUMN)}${String(result.sleeping).padStart(COUNT_COLUMN)}`
        + `${String(result.manifolds).padStart(COUNT_COLUMN)}${String(result.points).padStart(COUNT_COLUMN)}`
        + ` ${formatMs(result.tickMs)} ${formatMs(result.groupMs)} ${formatMs(result.solverMs)}  ${formatMs(result.contactsMs)} ${formatMs(result.solveMs)}  ${result.topDriftUnits.toFixed(DRIFT_DECIMALS).padStart(9)}`)];
}

function main(): void {
    const started = performance.now(), rounds = parseRounds();
    const cpu = os.cpus()[0]?.model.trim() ?? "unknown cpu";
    const settings = new PhysicsSettings();
    const lines = [
        `physics solver bench | ${runtimeLabel()} | ${os.platform()} ${os.arch()} | ${cpu}`,
        `median ms per tick over ${rounds} rounds of ${TICKS_PER_ROUND} ticks after settling; ${settings.solverSubsteps} substeps, ${settings.contactHertz} Hz contacts, ${TICKS_PER_SECOND} ticks per second`,
        "tick = World.step; group = whole physics group (membership, gather, broadphase, gravity, solver, position integration); solver = ContactSolverSystem;",
        "contacts = contact generation and warm-start matching; solve = prepare, substeps (gravity, warm start, soft solve, move, relax), restitution; max drift = largest horizontal move of a tracked box",
        "asleep = bodies asleep during the last tick; wake tick = median over rounds of the tick where a box dropped on each sleeping stack wakes them (asleep = bodies woken)",
        "",
    ];
    console.log(lines.join("\n"));
    const results: SceneResult[] = [];
    for (const scene of SCENES) {
        for (const sleepingEnabled of SLEEPING_VARIANTS) results.push(timeScene(scene, sleepingEnabled, rounds));
        console.log(`timed ${scene.name}`);
    }
    results.push(timeWakingTick(rounds));
    console.log("timed the waking tick");
    const table = resultTable(results);
    const elapsed = `total bench time ${((performance.now() - started) / MS_PER_SECOND).toFixed(SECONDS_DECIMALS)} s`;
    console.log(["", ...table, "", elapsed].join("\n"));
    writeFileSync(OUTPUT_FILE, [...lines, ...table, "", elapsed, ""].join("\n"));
}

main();
