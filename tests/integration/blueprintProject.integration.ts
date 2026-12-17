import {cpSync, mkdirSync, mkdtempSync, rmSync} from "fs";
import {join, resolve} from "path";
import {AUDIO_CHANNEL_NAME, readAudioCommand} from "../../src/engine/audio";
import {App, BeforeTranslationSystemGroup, EntityQuery, System} from "../../src/engine/core";
import type {Component, ComponentCtor, Entity, SystemCtor, World} from "../../src/engine/core";
import {consoleOverride} from "../../src/engine/debugging";
import {originalConsole} from "../../src/engine/debugging/originalConsole";
import {HostCommandReader, HostCommands} from "../../src/engine/hostCommands";
import {Input, Key, NO_MODIFIERS} from "../../src/engine/input";
import type {StartProject} from "../../src/engine/project/startGameTypes";
import {PrefabAsset} from "../../src/engine/scene";
import {MemoryHostCommandPlayer} from "../../src/engine/testing/memoryHostCommandPlayer";
import {MemoryPlatform} from "../../src/engine/testing/memoryPlatform";
import {ManualFrameScheduler} from "../../src/engine/testing/manualFrameScheduler";
import {LocalPosition} from "../../src/engine/translation";
import {UiEvents} from "../../src/engine/ui";
import type {UiEventType} from "../../src/engine/ui";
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
const BUMPER_MODULE = `${GENERATED_BLUEPRINTS_FOLDER}/bumper.ts`;
const PANEL_MODULE = `${GENERATED_BLUEPRINTS_FOLDER}/panel.ts`;
const SCORER_MODULE = `${GENERATED_BLUEPRINTS_FOLDER}/scorer.ts`;
const SCOREBOARD_SCRIPT = "scripts/scoreboard.ts";
const BLUEPRINT_MODULES = [BUMPER_MODULE, MOVER_MODULE, PANEL_MODULE, SCORER_MODULE, SHOT_MODULE, SPAWNER_MODULE];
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
const BALL_APART_X = 10;
const BALL_TOUCHING_X = 1.5;
const CONTACT_FRAMES = 3;
const NO_EVENTS = 0;
const ONE_EVENT = 1;
const RISE_HEIGHT = 5;
const TWEEN_SETTLE_FRAMES = 12;
const POINTER_X = 0;
const POINTER_Y = 0;
const BUMPER_NAME = "Bumper";
const BALL_NAME = "Ball";
const PANEL_NAME = "Panel";
const OTHER_PANEL_NAME = "OtherPanel";
const PLAY_COMMAND = "play";
const SCORER_NAME = "Scorer";
const IDLE_NAME = "Idle";
const NO_POINTS = 0;
const NO_HITS = 0;
const ONE_HIT = 1;
const RAISED_POINTS = 3;
const AWARDED_POINTS = 2;
const POINTS_MULTIPLIER = 2;
const STRAY_POINTS = 50;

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

interface Bumper extends Component {
    entered: number;
    stayed: number;
    exited: number;
    lastOther: Entity;
}

interface BumperModule {
    readonly Bumper: ComponentCtor<Bumper>;
}

interface Panel extends Component {
    clicks: number;
    changes: number;
}

interface PanelModule {
    readonly Panel: ComponentCtor<Panel>;
    readonly PanelSystem: SystemCtor<System>;
}

interface Scorer extends Component {
    total: number;
    hits: number;
    lastCount: number;
}

interface ScorerModule {
    readonly Scorer: ComponentCtor<Scorer> & {raiseScored(world: World, entity: Entity, points: number): void};
}

interface Scoreboard extends Component {
    awarded: number;
    raised: number;
    reported: number;
}

interface ScoreboardModule {
    readonly Scoreboard: ComponentCtor<Scoreboard>;
}

interface QueuedUiEvent {
    readonly type: UiEventType;
    readonly target: Entity;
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

function entityNamed(world: World, name: string): Entity | undefined {
    let found: Entity | undefined;
    new EntityQuery(world, [LocalPosition]).stream({}, {includeEntity: true}).forEach(row => {
        if (world.entityManager.nameOf(row.entity) === name) found = row.entity;
    });
    return found;
}

function componentOf<T extends Component>(world: World, entity: Entity | undefined, type: ComponentCtor<T>): T | undefined {
    return entity === undefined ? undefined : world.entityManager.getComponent<T>(entity, type);
}

function queueUiEventsBefore(world: World, panelSystem: SystemCtor<System>): QueuedUiEvent[] {
    const queued: QueuedUiEvent[] = [];
    class UiEventProbe extends System {
        protected override systemGroup() {
            return BeforeTranslationSystemGroup;
        }

        public override updateBefore(): readonly SystemCtor<System>[] {
            return [panelSystem];
        }

        onUpdate(): void {
            const events = this.world.resources.getOrCreate(UiEvents);
            for (const {type, target} of queued.splice(0)) events.emit(type, target, target, POINTER_X, POINTER_Y);
        }
    }
    world.getOrCreateSystem(UiEventProbe);
    return queued;
}

function playedAudioKinds(player: MemoryHostCommandPlayer): string[] {
    const reader = new HostCommandReader(), kinds: string[] = [];
    for (const batch of player.batches) {
        reader.reset(batch);
        while (reader.next()) {
            if (reader.channel === AUDIO_CHANNEL_NAME) kinds.push(readAudioCommand(reader).kind);
        }
    }
    player.clear();
    return kinds;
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
    expect(shotsBeforePlayback.at(LATEST_ENTRY) === NO_SHOTS, `the shot is not there before the command buffer plays back (${shotsBeforePlayback.join(", ")})`);
    loop.frames(ONE_FRAME);
    const spawned = shotPositions(world, Shot);
    const [firstShot] = spawned;
    expect(spawned.length === ONE_SHOT && firstShot?.y === SPAWN_HEIGHT, `fire spawned one shot at the given position after playback (${JSON.stringify(spawned)})`);
    const echoes = shotEchoPaths(world, Shot);
    expect(echoes.length === ONE_SHOT && echoes[0] === SHOT_PREFAB, `the Shot the Spawner added got its echo variable's default prefab (${echoes.join(", ")})`);
    const marked = moverStates(world, Mover).find(state => !state.moving);
    expect(marked?.travelled === MARKED_TRAVEL, `the Spawner set the idle target's travelled through its entity variable (${describe(moverStates(world, Mover))})`);
    const changed = moverChangedSince(world, Mover, mark);
    expect(changed.includes(false), `the cross-entity Set stamped the idle row for a filterLastUpdated reader (changed rows moving: ${JSON.stringify(changed)})`);

    pressKey(world, Key.Down);
    loop.frames(ONE_FRAME);
    expect(shotsBeforePlayback.at(LATEST_ENTRY) === ONE_SHOT, `the shot is still there before its destroy plays back (${shotsBeforePlayback.join(", ")})`);
    loop.frames(ONE_FRAME);
    const cleared = shotPositions(world, Shot);
    expect(cleared.length === NO_SHOTS, `clear destroyed the shot after playback (${JSON.stringify(cleared)})`);
}

function stepContacts(world: World, loop: FixtureLoop, folder: string): void {
    const {Bumper} = require(join(folder, BUMPER_MODULE)) as BumperModule;
    const bumper = componentOf(world, entityNamed(world, BUMPER_NAME), Bumper), ball = entityNamed(world, BALL_NAME);
    const ballPosition = componentOf(world, ball, LocalPosition);
    const counts = () => JSON.stringify({entered: bumper?.entered, stayed: bumper?.stayed, exited: bumper?.exited});
    expect(bumper?.entered === NO_EVENTS && bumper.stayed === NO_EVENTS && bumper.exited === NO_EVENTS, `apart, the Bumper saw no contact (${counts()})`);
    if (ballPosition !== undefined) ballPosition.x = BALL_TOUCHING_X;
    loop.frames(CONTACT_FRAMES);
    expect(bumper?.entered === ONE_EVENT && bumper.lastOther === ball, `touching, Contact Entered fired once and gave the ball as the other entity (${counts()})`);
    const stayedWhileTouching = bumper?.stayed ?? NO_EVENTS;
    expect(stayedWhileTouching > NO_EVENTS && bumper?.exited === NO_EVENTS, `while touching, Contact Stayed fired and Contact Exited did not (${counts()})`);
    if (ballPosition !== undefined) ballPosition.x = BALL_APART_X;
    loop.frames(CONTACT_FRAMES);
    expect(bumper?.exited === ONE_EVENT && bumper.entered === ONE_EVENT, `apart again, Contact Exited fired once (${counts()})`);
}

function stepUiEvents(world: World, loop: FixtureLoop, folder: string, player: MemoryHostCommandPlayer): void {
    const {Panel, PanelSystem} = require(join(folder, PANEL_MODULE)) as PanelModule;
    const panelEntity = entityNamed(world, PANEL_NAME), otherEntity = entityNamed(world, OTHER_PANEL_NAME);
    const panel = componentOf(world, panelEntity, Panel), other = componentOf(world, otherEntity, Panel);
    const queued = queueUiEventsBefore(world, PanelSystem);
    loop.frames(ONE_FRAME);
    player.clear();
    if (panelEntity !== undefined) queued.push({type: "click", target: panelEntity});
    loop.frames(ONE_FRAME);
    const counts = () => JSON.stringify({clicks: [panel?.clicks, other?.clicks], changes: [panel?.changes, other?.changes]});
    expect(panel?.clicks === ONE_EVENT && other?.clicks === NO_EVENTS, `UI Click fired on the clicked panel only (${counts()})`);
    const kinds = playedAudioKinds(player);
    expect(kinds.includes(PLAY_COMMAND), `the click played the panel's sound through the host commands (${kinds.join(", ")})`);
    loop.frames(TWEEN_SETTLE_FRAMES);
    const risen = componentOf(world, panelEntity, LocalPosition)?.y, unmoved = componentOf(world, otherEntity, LocalPosition)?.y;
    expect(risen === RISE_HEIGHT && unmoved === NO_TRAVEL, `the click's tween moved the clicked panel to its target (${risen}, other ${unmoved})`);
    expect(panel?.clicks === ONE_EVENT, `a click fires UI Click in its own frame only (${counts()})`);
    if (otherEntity !== undefined) queued.push({type: "change", target: otherEntity});
    loop.frames(ONE_FRAME);
    expect(other?.changes === ONE_EVENT && panel?.changes === NO_EVENTS && other.clicks === NO_EVENTS, `UI Change fired on the changed panel and UI Click did not (${counts()})`);
}

function stepScoring(world: World, loop: FixtureLoop, folder: string): void {
    const {Scorer} = require(join(folder, SCORER_MODULE)) as ScorerModule;
    const {Scoreboard} = require(join(folder, SCOREBOARD_SCRIPT)) as ScoreboardModule;
    const entity = entityNamed(world, SCORER_NAME);
    const scorer = componentOf(world, entity, Scorer), board = componentOf(world, entity, Scoreboard);
    const state = () => JSON.stringify({total: scorer?.total, hits: scorer?.hits, lastCount: scorer?.lastCount, reported: board?.reported});
    expect(scorer?.total === NO_POINTS && scorer.hits === NO_HITS, `the Scorer starts with no points and no hits (${state()})`);
    if (board !== undefined) board.raised = RAISED_POINTS;
    loop.frames(ONE_FRAME);
    const raisedTotal = RAISED_POINTS * POINTS_MULTIPLIER;
    expect(scorer?.total === raisedTotal && scorer.hits === ONE_HIT, `an event raised by a hand-written system ran the graph in the same tick, through its function and the project function (${state()})`);
    expect(scorer?.lastCount === NO_HITS, `the event the graph raised on its owner has not run in the tick it was raised (${state()})`);
    loop.frames(ONE_FRAME);
    expect(scorer?.lastCount === ONE_HIT && scorer.hits === ONE_HIT, `the event the graph raised ran on the next tick with its parameter, and scored did not run again (${state()})`);
    if (board !== undefined) board.awarded = AWARDED_POINTS;
    loop.frames(ONE_FRAME);
    const awardedTotal = raisedTotal + AWARDED_POINTS * POINTS_MULTIPLIER;
    expect(scorer?.total === awardedTotal && board?.reported === awardedTotal && scorer.hits === ONE_HIT, `a hand-written system called the exported graph function, which returned the new total (${state()})`);
    const idle = entityNamed(world, IDLE_NAME);
    if (idle !== undefined) Scorer.raiseScored(world, idle, STRAY_POINTS);
    loop.frames(ONE_FRAME);
    expect(scorer?.total === awardedTotal && scorer.hits === ONE_HIT, `an event raised on an entity without the component runs nothing (${state()})`);
}

async function stepFixture(folder: string): Promise<void> {
    const {startProject} = require(join(folder, GENERATED_GAME_FILE)) as GameModule;
    const scheduler = new ManualFrameScheduler();
    const platform = new MemoryPlatform({fileSource: nodePlatform().files, frameScheduler: scheduler});
    const world = new App({platform}).createWorld();
    const player = new MemoryHostCommandPlayer();
    world.resources.getOrCreate(HostCommands).player = player;
    await startProject(world, {directory: folder});
    world.startLoop();
    const loop = new FixtureLoop(world, platform, scheduler);
    stepMovers(world, loop, folder);
    stepSpawner(world, loop, folder);
    stepContacts(world, loop, folder);
    stepUiEvents(world, loop, folder, player);
    stepScoring(world, loop, folder);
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
