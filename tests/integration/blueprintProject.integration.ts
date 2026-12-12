import {cpSync, mkdirSync, mkdtempSync, rmSync} from "fs";
import {join, resolve} from "path";
import {App, BeforeTranslationSystemGroup, EntityQuery, System} from "../../src/engine/core";
import type {Component, ComponentCtor, Entity, SystemCtor, World} from "../../src/engine/core";
import {consoleOverride} from "../../src/engine/debugging";
import {originalConsole} from "../../src/engine/debugging/originalConsole";
import {Input, Key, NO_MODIFIERS} from "../../src/engine/input";
import type {StartProject} from "../../src/engine/project/startGameTypes";
import {PrefabAsset} from "../../src/engine/scene";
import {MemoryPlatform} from "../../src/engine/testing/memoryPlatform";
import {ManualFrameScheduler} from "../../src/engine/testing/manualFrameScheduler";
import {LocalPosition} from "../../src/engine/translation";
import {nodePlatform} from "../../src/hosts/terminal";
import {BLUEPRINTS_GENERATOR_NAME} from "../../src/toolchain/blueprints/compileBlueprint";
import {checkGeneratedFiles, writeGeneratedFiles} from "../../src/toolchain/generate/generatedFiles";
import {ONE_SHOT_PROGRAM_HOST} from "../../src/toolchain/generate/projectSources";
import {projectTypeDiagnostics} from "../../src/toolchain/generate/projectTypeDiagnostics";
import {GENERATED_BLUEPRINTS_FOLDER, GENERATED_GAME_FILE} from "../../src/toolchain/projectLayout";

const ROOT = resolve(__dirname, "..", "..");
const FIXTURE_PROJECT = join(ROOT, "tests", "support", "blueprintProject");
const FIXTURE_PARENT = join(ROOT, "dist");
const FIXTURE_PREFIX = "blueprintProject-fixture-";
const MOVER_MODULE = `${GENERATED_BLUEPRINTS_FOLDER}/mover.ts`;
const SHOT_MODULE = `${GENERATED_BLUEPRINTS_FOLDER}/shot.ts`;
const SPAWNER_MODULE = `${GENERATED_BLUEPRINTS_FOLDER}/spawner.ts`;
const BLUEPRINT_MODULES = [MOVER_MODULE, SHOT_MODULE, SPAWNER_MODULE];
const SHOT_PREFAB = "prefabs/shot.prefab.json";
const BEGIN_MESSAGE = "mover began";
const OWNER_COUNT = 2;
const WARM_UP_FRAMES = 3;
const ONE_FRAME = 1;
const NO_TRAVEL = 0;
const LIFT_UNITS = 100;
const ADVANCE_UNITS_PER_TICK = 1;
const TRAVEL_UNITS_PER_TICK = 2;
const CLIMB_UNITS = -1;
const IDLE_START_X = 10;
const NOT_REPEATED = false;
const NO_SHOTS = 0;
const ONE_SHOT = 1;
const SPAWN_HEIGHT = 50;
const MARKED_TRAVEL = 42;
const LATEST_ENTRY = -1;

interface Mover extends Component {
    moving: boolean;
    travelled: number;
}

interface MoverModule {
    readonly Mover: ComponentCtor<Mover>;
}

interface Spawner extends Component {
    shot: unknown;
    target: Entity;
}

interface SpawnerModule {
    readonly Spawner: ComponentCtor<Spawner>;
    readonly SpawnerSystem: SystemCtor<System>;
}

interface Shot extends Component {
    echo: unknown;
}

interface ShotModule {
    readonly Shot: ComponentCtor<Shot>;
    readonly ShotSystem: SystemCtor<System>;
}

interface GameModule {
    readonly startProject: StartProject;
}

interface MoverState {
    readonly moving: boolean;
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly travelled: number;
}

function log(message: string): void {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string): void {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

let beginMessages = 0;
const beginRecorder: Console = Object.create(originalConsole);
beginRecorder.log = (...data: unknown[]) => {
    if (data.map(String).join(" ") === BEGIN_MESSAGE) beginMessages++;
};

class FixtureLoop {
    private frameTimeMs = 0;

    public constructor(private readonly world: World, private readonly platform: MemoryPlatform, private readonly scheduler: ManualFrameScheduler) {
    }

    public frames(count: number): void {
        for (let frame = 0; frame < count; frame++) {
            this.frameTimeMs += this.world.loopTiming.tickDeltaMs;
            this.platform.setNow(this.frameTimeMs);
            this.scheduler.frame(this.frameTimeMs);
        }
    }
}

function moverStates(world: World, mover: ComponentCtor<Mover>): MoverState[] {
    const states: MoverState[] = [];
    new EntityQuery(world, [mover, LocalPosition]).stream({read: {mover, position: LocalPosition}}).forEach(({mover: state, position}) => {
        states.push({moving: state.moving, x: position.x, y: position.y, z: position.z, travelled: state.travelled});
    });
    return states;
}

function moverChangedSince(world: World, mover: ComponentCtor<Mover>, stamp: number): boolean[] {
    const moving: boolean[] = [];
    new EntityQuery(world, [mover]).stream({read: {mover}}, {filterLastUpdated: stamp, includeDisabled: true}).forEach(row => {
        moving.push(row.mover.moving);
    });
    return moving;
}

interface ShotPosition {
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

function shotPositions(world: World, shot: ComponentCtor<Component>): ShotPosition[] {
    const positions: ShotPosition[] = [];
    new EntityQuery(world, [shot, LocalPosition]).stream({read: {position: LocalPosition}}).forEach(({position}) => {
        positions.push({x: position.x, y: position.y, z: position.z});
    });
    return positions;
}

function spawnerShots(world: World, spawner: ComponentCtor<Spawner>): unknown[] {
    const shots: unknown[] = [];
    new EntityQuery(world, [spawner]).stream({read: {spawner}}).forEach(row => {
        shots.push(row.spawner.shot);
    });
    return shots;
}

function shotEchoPaths(world: World, shot: ComponentCtor<Shot>): string[] {
    const paths: string[] = [];
    new EntityQuery(world, [shot]).stream({read: {shot}}).forEach(row => {
        paths.push(row.shot.echo instanceof PrefabAsset ? row.shot.echo.sourcePath : String(row.shot.echo));
    });
    return paths;
}

function recordShotsBeforePlayback(world: World, spawnerSystem: SystemCtor<System>, shotSystem: SystemCtor<System>, shot: ComponentCtor<Component>): number[] {
    const counts: number[] = [];
    class ShotCountProbe extends System {
        private readonly _shots = this.createEntityQuery([shot]);

        protected override systemGroup() {
            return BeforeTranslationSystemGroup;
        }

        public override updateAfter(): readonly SystemCtor<System>[] {
            return [spawnerSystem, shotSystem];
        }

        onUpdate(): void {
            counts.push(this._shots.enabledEntityCount());
        }
    }
    world.getOrCreateSystem(ShotCountProbe);
    return counts;
}

function pressKey(world: World, key: Key): void {
    world.resources.get(Input).enqueue({type: "keyDown", key, repeat: NOT_REPEATED, ...NO_MODIFIERS});
}

function describe(states: readonly MoverState[]): string {
    return JSON.stringify(states);
}

function generateFixture(folder: string): void {
    const generated = writeGeneratedFiles(folder, ONE_SHOT_PROGRAM_HOST, projectTypeDiagnostics);
    const blueprintFiles = generated.files.filter(file => file.generator.name === BLUEPRINTS_GENERATOR_NAME).map(file => file.path);
    const expectedFiles = BLUEPRINT_MODULES.map(module => join(folder, module));
    const writesEachGraph = blueprintFiles.length === expectedFiles.length && expectedFiles.every(file => blueprintFiles.includes(file));
    expect(writesEachGraph, `generate writes one blueprint module per graph (${blueprintFiles.join(", ")})`);
    expect(generated.warnings.length === 0, `the fixture generates without warnings (${generated.warnings.join(" | ")})`);
    const diagnostics = generated.typeDiagnostics ?? [];
    expect(diagnostics.length === 0, `the generated blueprint module typechecks${diagnostics.length > 0 ? ": " + diagnostics.join(" | ") : ""}`);
    const outdated = checkGeneratedFiles(folder).files.filter(file => file.state !== "upToDate").map(file => file.path);
    expect(outdated.length === 0, `the written fixture passes --check (${outdated.join(", ")})`);
}

function stepMovers(world: World, loop: FixtureLoop, folder: string): void {
    const {Mover} = require(join(folder, MOVER_MODULE)) as MoverModule;
    loop.frames(WARM_UP_FRAMES);
    const warmedUp = moverStates(world, Mover);
    const moving = warmedUp.find(state => state.moving);
    const idle = warmedUp.find(state => !state.moving);
    expect(warmedUp.length === OWNER_COUNT && moving !== undefined && idle !== undefined, `the scene holds a moving and an idle Mover (${describe(warmedUp)})`);
    expect(beginMessages === OWNER_COUNT, `Begin printed once per entity (${beginMessages})`);
    expect(warmedUp.every(state => state.z === LIFT_UNITS), `Begin lifted each entity once (${describe(warmedUp)})`);
    expect(moving?.x === WARM_UP_FRAMES * ADVANCE_UNITS_PER_TICK, `Tick advanced the moving entity once per tick (${moving?.x})`);
    expect(moving?.travelled === WARM_UP_FRAMES * TRAVEL_UNITS_PER_TICK, `Tick added the config's travel to the moving entity (${moving?.travelled})`);
    expect(idle?.x === IDLE_START_X && idle.travelled === NO_TRAVEL, `the branch kept Tick off the idle entity (${describe(warmedUp)})`);

    const mark = world.changeStamps.advance();
    loop.frames(ONE_FRAME);
    const changed = moverChangedSince(world, Mover, mark);
    expect(changed.length === 1 && changed[0] === true, `a frame with no Set left the idle row unstamped (changed rows moving: ${JSON.stringify(changed)})`);

    pressKey(world, Key.Up);
    loop.frames(ONE_FRAME);
    const stepped = moverStates(world, Mover);
    expect(stepped.every(state => state.y === CLIMB_UNITS), `the moveUp step climbed each entity once (${describe(stepped)})`);
    loop.frames(ONE_FRAME);
    const held = moverStates(world, Mover);
    expect(held.every(state => state.y === CLIMB_UNITS), `holding moveUp takes no further step (${describe(held)})`);
    expect(beginMessages === OWNER_COUNT, `Begin did not run again (${beginMessages})`);
}

function stepSpawner(world: World, loop: FixtureLoop, folder: string): void {
    const {Mover} = require(join(folder, MOVER_MODULE)) as MoverModule;
    const {Spawner, SpawnerSystem} = require(join(folder, SPAWNER_MODULE)) as SpawnerModule;
    const {Shot, ShotSystem} = require(join(folder, SHOT_MODULE)) as ShotModule;
    const [loadedShot] = spawnerShots(world, Spawner);
    const loadedPath = loadedShot instanceof PrefabAsset ? loadedShot.sourcePath : String(loadedShot);
    expect(loadedShot instanceof PrefabAsset && loadedShot.sourcePath === SHOT_PREFAB, `the scene's Spawner left shot out and got the default prefab (${loadedPath})`);
    const shotsBeforePlayback = recordShotsBeforePlayback(world, SpawnerSystem, ShotSystem, Shot);

    const mark = world.changeStamps.advance();
    pressKey(world, Key.Space);
    loop.frames(ONE_FRAME);
    const spawned = shotPositions(world, Shot);
    const [firstShot] = spawned;
    expect(shotsBeforePlayback.at(LATEST_ENTRY) === NO_SHOTS, `the shot is not there before the command buffer plays back (${shotsBeforePlayback.join(", ")})`);
    expect(spawned.length === ONE_SHOT && firstShot?.y === SPAWN_HEIGHT, `fire spawned one shot at the given position after playback (${JSON.stringify(spawned)})`);
    const echoes = shotEchoPaths(world, Shot);
    expect(echoes.length === ONE_SHOT && echoes[0] === SHOT_PREFAB, `the Shot the Spawner added got its echo variable's default prefab (${echoes.join(", ")})`);
    const marked = moverStates(world, Mover).find(state => !state.moving);
    expect(marked?.travelled === MARKED_TRAVEL, `the Spawner set the idle target's travelled through its entity variable (${describe(moverStates(world, Mover))})`);
    const changed = moverChangedSince(world, Mover, mark);
    expect(changed.includes(false), `the cross-entity Set stamped the idle row for a filterLastUpdated reader (changed rows moving: ${JSON.stringify(changed)})`);

    pressKey(world, Key.Down);
    loop.frames(ONE_FRAME);
    const cleared = shotPositions(world, Shot);
    expect(shotsBeforePlayback.at(LATEST_ENTRY) === ONE_SHOT, `the shot is still there before its destroy plays back (${shotsBeforePlayback.join(", ")})`);
    expect(cleared.length === NO_SHOTS, `clear destroyed the shot after playback (${JSON.stringify(cleared)})`);
}

async function stepFixture(folder: string): Promise<void> {
    const {startProject} = require(join(folder, GENERATED_GAME_FILE)) as GameModule;
    const scheduler = new ManualFrameScheduler();
    const platform = new MemoryPlatform({fileSource: nodePlatform().files, frameScheduler: scheduler});
    const world = new App({platform}).createWorld();
    await startProject(world, {directory: folder});
    world.startLoop();
    const loop = new FixtureLoop(world, platform, scheduler);
    stepMovers(world, loop, folder);
    stepSpawner(world, loop, folder);
    world.stop();
}

async function main(): Promise<void> {
    mkdirSync(FIXTURE_PARENT, {recursive: true});
    const folder = mkdtempSync(join(FIXTURE_PARENT, FIXTURE_PREFIX));
    consoleOverride.addConsoleEventListener(beginRecorder);
    try {
        cpSync(FIXTURE_PROJECT, folder, {recursive: true});
        generateFixture(folder);
        if (failures === 0) await stepFixture(folder);
    } finally {
        consoleOverride.removeConsoleEventListener(beginRecorder);
        rmSync(folder, {recursive: true, force: true});
    }
    if (failures > 0) {
        console.error(`${failures} blueprint project failures`);
        process.exit(1);
    }
    log("blueprint project integration test OK");
    process.exit(0);
}

void main();
