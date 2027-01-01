import {EntityQuery} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {Key} from "../../../src/engine/input";
import {MemorySaveDataStore, saveDocumentText} from "../../../src/engine/saveData";
import {hexColorText} from "../../../src/engine/rendering";
import type {Color} from "../../../src/engine/rendering";
import {RenderMesh} from "../../../src/engine/rendering/3d";
import {LocalPosition, LocalScale, Parent} from "../../../src/engine/translation";
import {MarbleMedal} from "../../../demo/marble/generated/resources";
import type {LevelSetPalette} from "../../../demo/marble/generated/resources";
import {Backdrop, PlainFloor, Wall} from "../../../demo/marble/scripts/components";
import {levelSetOf} from "../../../demo/marble/scripts/levelSets";
import {MarbleMenuAction} from "../../../demo/marble/scripts/menuComponents";
import {LEVEL_NUMBER_OFFSET} from "../../../demo/marble/scripts/levels";
import {FloorSwitch, SweeperArm, SwitchButton, SwitchGate} from "../../../demo/marble/scripts/pieceComponents";
import {isLevelUnlocked, marbleProgressOf} from "../../../demo/marble/scripts/progress";
import {noProgress, PROGRESS_DOCUMENT} from "../../../demo/marble/scripts/saveDocument";
import {loadMarbleLevel} from "../../../demo/marble/scripts/sceneFlow";
import {sweeperRadiansPerSecond} from "../../../demo/marble/scripts/sweepers";
import {FRAME_MS, TICKS_PER_SECOND} from "../../support/marble/driver";
import type {MarbleDriver, Waypoint} from "../../support/marble/driver";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {progressStore, record, startCellsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";
import {sweeperCrossingZ} from "../../support/marble/world2Routes";

const FIRST_LEVEL = 0;
const SWITCHBACK_LEVEL = 8;
const THIN_ICE_LEVEL = 9;
const WINDMILLS_LEVEL = 10;
const UNLOCKED_LEVELS: readonly string[] = ["lanes", "labyrinth", "ferries", "summit", "bumper-alley", "slipstream", "grand-tour", "switchback", "thin-ice", "windmills", "clockwork"];
const FIRST_WORLD_LEVEL_IDS: readonly string[] = ["first-roll", "lanes", "labyrinth", "ferries", "summit", "bumper-alley", "slipstream", "grand-tour"];
const SLIDE_FRAMES = TICKS_PER_SECOND;
const STEER_FRAMES = TICKS_PER_SECOND / 2;
const SETTLE_FRAMES = 30;
const PRESS_FRAMES = 6;
const PUSH_UNITS_PER_SECOND = 3;
const ROLL_UNITS_PER_SECOND = 2;
const STILL = 0;
const ICE_FARTHER = 1.2;
const SAND_SHORTER = 0.6;
const NORMAL_START: Waypoint = [-5.0, 5.0];
const ICE_START: Waypoint = [-1.2, -4.7];
const SAND_START: Waypoint = [-4.8, -0.6];
const EAST_PUSH: Waypoint = [PUSH_UNITS_PER_SECOND, STILL];
const NORTH_PUSH: Waypoint = [STILL, PUSH_UNITS_PER_SECOND];
const AT_REST: Waypoint = [STILL, STILL];
const START_SWITCH: Waypoint = [-1.6, -4.4];
const TIMED_SWITCH: Waypoint = [4.6, -0.6];
const AWAY_FROM_THE_SWITCH: Waypoint = [4.8, -2.2];
const BEFORE_THE_SOUTH_GATE: Waypoint = [0.2, -4.4];
const BEFORE_THE_NORTH_GATE: Waypoint = [-4.8, 0.2];
const SOUTH_GATE_X = 1.6;
const NORTH_GATE_Z = 1.6;
const GATE_HALF_THICKNESS_UNITS = 0.2;
const MARBLE_RADIUS_UNITS = 0.4;
const CONTACT_SLACK_UNITS = 0.05;
const SETTLED_GATE_UNITS = 0.01;
const SOUTH_GATE = "gateSouth";
const NORTH_GATE = "gateNorth";
const START_SWITCH_NAME = "switchStart";
const TIMED_SWITCH_NAME = "switchTimed";
const BRIDGE_ARM = {name: "sweeperBridge", pivot: [2.4, -1.4] as const, halfLength: 3.0};
const NORTH_ARM = "sweeperNorth";
const ON_THE_BRIDGE: Waypoint = [4.7, -1.4];
const PUSHED_UNITS = 0.3;
const ANGLE_TOLERANCE_RAD = 1e-3;
const SWITCH_SOUND = "switchOn.wav";
const TICK_SOUND = "switchTick.wav";
const GATE_SOUND = "gateClose.wav";
const SWEEPER_SOUND = "sweeperHit.wav";
const NO_PLAYS = 0;
const NO_RUNS = 0;
const NO_FALLS = 0;
const OLD_MARATHON_SPLIT_MS = 20000;
const CLEARED_LEVEL_MS = 30000;
const FIRST_RUN = 1;
const HALF = 0.5;
const UNNAMED = "";
const FIRST_WORLD = 0;
const SECOND_WORLD = 1;
const ONE_COLOR = 1;
const NONE = 0;

interface GateSample {
    readonly open: boolean;
    readonly y: number;
    readonly closedY: number;
}

const NO_GATE: GateSample = {open: false, y: Number.NaN, closedY: Number.NaN};

function gateOf(world: DebugWorld, name: string): GateSample {
    let found = NO_GATE;
    new EntityQuery(world, [SwitchGate, LocalPosition]).stream({read: {gate: SwitchGate, position: LocalPosition}}, {includeEntity: true}).consume(row => {
        if (world.entityManager.nameOf(row.entity) === name) found = {open: row.gate.open, y: row.position.y, closedY: row.gate.closedYUnits};
    });
    return found;
}

type SwitchSample = Readonly<Pick<FloorSwitch, "pressed" | "openMs">>;
type ArmSample = Readonly<Pick<SweeperArm, "pace" | "direction">>;

function switchOf(world: DebugWorld, name: string): SwitchSample | undefined {
    let found: SwitchSample | undefined;
    new EntityQuery(world, [FloorSwitch]).stream({read: {floorSwitch: FloorSwitch}}, {includeEntity: true}).consume(row => {
        if (world.entityManager.nameOf(row.entity) === name) found = row.floorSwitch;
    });
    return found;
}

function buttonHalfOf(world: DebugWorld, switchName: string): number {
    let half = Number.NaN;
    new EntityQuery(world, [SwitchButton, Parent, LocalScale]).stream({read: {parent: Parent, scale: LocalScale}}).consume(row => {
        if ((world.entityManager.nameOf(row.parent.entity) ?? UNNAMED) === switchName) half = row.scale.x;
    });
    return half;
}

function armOf(world: DebugWorld, name: string): ArmSample | undefined {
    let found: ArmSample | undefined;
    new EntityQuery(world, [SweeperArm]).stream({read: {arm: SweeperArm}}, {includeEntity: true}).consume(row => {
        if (world.entityManager.nameOf(row.entity) === name) found = row.arm;
    });
    return found;
}

interface BoardColors {
    readonly floors: Set<Color>;
    readonly walls: Set<Color>;
    readonly gates: Set<Color>;
    readonly backdropTints: Set<Color>;
    readonly backdropMeshes: number;
}

function boardColorsOf(world: DebugWorld): BoardColors {
    const floors = new Set<Color>(), walls = new Set<Color>(), gates = new Set<Color>(), backdropTints = new Set<Color>();
    let backdropMeshes = NONE;
    new EntityQuery(world, [PlainFloor, RenderMesh]).stream({read: {mesh: RenderMesh}}).consume(row => void floors.add(row.mesh.color));
    new EntityQuery(world, [Wall, RenderMesh], [SwitchGate]).stream({read: {mesh: RenderMesh}}).consume(row => void walls.add(row.mesh.color));
    new EntityQuery(world, [SwitchGate, RenderMesh]).stream({read: {mesh: RenderMesh}}).consume(row => void gates.add(row.mesh.color));
    new EntityQuery(world, [Backdrop, RenderMesh]).stream({read: {mesh: RenderMesh}}).consume(row => {
        backdropTints.add(row.mesh.color);
        if (row.mesh.mesh !== undefined) backdropMeshes++;
    });
    return {floors, walls, gates, backdropTints, backdropMeshes};
}

function hexOf(colors: ReadonlySet<Color>): string {
    return [...colors].map(color => hexColorText(color)).join(", ");
}

function onlyColor(colors: ReadonlySet<Color>, color: Color): boolean {
    return colors.size === ONE_COLOR && colors.has(color);
}

function expectPalette(session: MarbleSession, place: string, world: number): void {
    const palette: LevelSetPalette = session.driver.config.levelSets[world].palette, board = boardColorsOf(session.world);
    expect(onlyColor(board.floors, palette.floorColor), `${place}: every plain floor piece takes the floor colour of ${session.driver.config.levelSets[world].name} (${hexOf(board.floors)})`);
    expect(onlyColor(board.walls, palette.wallColor), `${place}: every wall takes its wall colour (${hexOf(board.walls)})`);
    expect(onlyColor(board.backdropTints, palette.backdropTint), `${place}: the backdrop takes its tint (${hexOf(board.backdropTints)})`);
    expect(!board.gates.has(palette.wallColor), `${place}: gates keep their own colour (${hexOf(board.gates)})`);
    expect(board.backdropMeshes === NONE, `${place}: cells draw no backdrop mesh, only the clear colour`);
}

function travelAfterPush(driver: MarbleDriver, start: Waypoint, push: Waypoint): number {
    driver.release();
    driver.step(SETTLE_FRAMES);
    driver.placeMarble(start, push);
    driver.step(SLIDE_FRAMES);
    const marble = driver.marble();
    return Math.hypot(marble.x - start[0], marble.z - start[1]);
}

function speedAfterSteering(driver: MarbleDriver, start: Waypoint): number {
    driver.release();
    driver.step(SETTLE_FRAMES);
    driver.placeMarble(start, AT_REST);
    driver.hold([Key.D]);
    driver.step(STEER_FRAMES);
    driver.release();
    const marble = driver.marble();
    return Math.hypot(marble.vx, marble.vz);
}

async function startLevel(levelIndex: number): Promise<MarbleSession> {
    const session = await startCellsMarble(progressStore([], UNLOCKED_LEVELS));
    expect(await session.driver.startLevelFromTitle(levelIndex), `${session.driver.config.levels[levelIndex].name} starts from the title`);
    return session;
}

async function checkSurfaces(): Promise<void> {
    log("--- ice keeps the marble sliding and steers sluggishly, sand stops it");
    const session = await startLevel(THIN_ICE_LEVEL), {driver} = session;
    const normal = travelAfterPush(driver, NORMAL_START, EAST_PUSH);
    const ice = travelAfterPush(driver, ICE_START, EAST_PUSH);
    const sand = travelAfterPush(driver, SAND_START, NORTH_PUSH);
    expect(ice > normal * ICE_FARTHER, `after the same push the marble slides farther on ice (${ice.toFixed(2)}) than on the floor (${normal.toFixed(2)})`);
    expect(sand < normal * SAND_SHORTER, `after the same push sand stops the marble sooner (${sand.toFixed(2)})`);
    const iceSpeed = speedAfterSteering(driver, ICE_START), normalSpeed = speedAfterSteering(driver, NORMAL_START);
    expect(iceSpeed < normalSpeed, `the same tilt speeds the marble up less on ice (${iceSpeed.toFixed(2)}) than on the floor (${normalSpeed.toFixed(2)})`);
    expect(driver.state.falls === NO_FALLS, "no push dropped the marble");
    session.world.stop();
}

function rollInto(driver: MarbleDriver, start: Waypoint, push: Waypoint): void {
    driver.release();
    driver.placeMarble(start, push);
    driver.step(SLIDE_FRAMES);
}

function pressSwitchAt(driver: MarbleDriver, at: Waypoint): void {
    driver.release();
    driver.placeMarble(at, AT_REST);
    driver.step(PRESS_FRAMES);
}

function gateSunk(session: MarbleSession, name: string): boolean {
    const gate = gateOf(session.world, name);
    return gate.y <= gate.closedY - session.driver.config.gates.sinkUnits + SETTLED_GATE_UNITS;
}

function gateRaised(session: MarbleSession, name: string): boolean {
    const gate = gateOf(session.world, name);
    return Math.abs(gate.y - gate.closedY) <= SETTLED_GATE_UNITS;
}

async function checkSwitchesAndGates(): Promise<void> {
    log("--- a switch opens its gate, a timed switch closes it again, a retry resets the gates");
    const session = await startLevel(SWITCHBACK_LEVEL), {driver, world, hostCommands} = session;
    const blockedX = SOUTH_GATE_X - GATE_HALF_THICKNESS_UNITS - MARBLE_RADIUS_UNITS + CONTACT_SLACK_UNITS;
    expect(!gateOf(world, SOUTH_GATE).open && gateRaised(session, SOUTH_GATE), "the south gate starts closed");
    rollInto(driver, BEFORE_THE_SOUTH_GATE, [ROLL_UNITS_PER_SECOND, STILL]);
    expect(driver.marble().x < blockedX, `the closed gate stops the marble (x ${driver.marble().x.toFixed(2)})`);
    pressSwitchAt(driver, START_SWITCH);
    expect(switchOf(world, START_SWITCH_NAME)?.pressed === true && hostCommands.playsOf(SWITCH_SOUND).length > NO_PLAYS, "rolling onto the switch presses it with a click");
    expect(driver.stepUntil(() => gateSunk(session, SOUTH_GATE)) && gateOf(world, SOUTH_GATE).open, "its gate sinks into the floor");
    driver.placeMarble(BEFORE_THE_SOUTH_GATE, [ROLL_UNITS_PER_SECOND, STILL]);
    expect(driver.stepUntil(() => driver.marble().x > SOUTH_GATE_X + MARBLE_RADIUS_UNITS), `the open gate no longer blocks (x ${driver.marble().x.toFixed(2)})`);

    const openMs = switchOf(world, TIMED_SWITCH_NAME)?.openMs ?? STILL, fullHalf = buttonHalfOf(world, TIMED_SWITCH_NAME);
    const timedPressed = () => switchOf(world, TIMED_SWITCH_NAME)?.pressed === true;
    pressSwitchAt(driver, TIMED_SWITCH);
    driver.placeMarble(AWAY_FROM_THE_SWITCH, AT_REST);
    expect(driver.stepUntil(() => gateSunk(session, NORTH_GATE)), "the timed switch opens the matching gate");
    driver.step(Math.round(openMs * HALF / FRAME_MS));
    const halfway = buttonHalfOf(world, TIMED_SWITCH_NAME);
    expect(halfway < fullHalf && timedPressed(), `halfway through its ${openMs} ms the button has shrunk as a countdown (${halfway.toFixed(2)} of ${fullHalf.toFixed(2)})`);
    expect(driver.stepUntil(() => !timedPressed()) && driver.stepUntil(() => gateRaised(session, NORTH_GATE)), "when the time runs out the switch pops up and the gate rises again");
    expect(hostCommands.playsOf(TICK_SOUND).length > NO_PLAYS && hostCommands.playsOf(GATE_SOUND).length > NO_PLAYS, "the countdown ticks and the closing gate sounds");
    rollInto(driver, BEFORE_THE_NORTH_GATE, [STILL, ROLL_UNITS_PER_SECOND]);
    expect(driver.marble().z < NORTH_GATE_Z - GATE_HALF_THICKNESS_UNITS - MARBLE_RADIUS_UNITS + CONTACT_SLACK_UNITS, `the closed gate blocks again (z ${driver.marble().z.toFixed(2)})`);

    driver.press(Key.R);
    expect(await driver.levelLoaded(), "R retries the level");
    expect(!gateOf(world, SOUTH_GATE).open && gateRaised(session, SOUTH_GATE) && switchOf(world, START_SWITCH_NAME)?.pressed === false, "the retry closes the opened gate and resets its switch");
    session.world.stop();
}

function angleStep(fromRad: number, toRad: number): number {
    return Math.atan2(Math.sin(toRad - fromRad), Math.cos(toRad - fromRad));
}

async function checkSweepers(): Promise<void> {
    log("--- sweeper arms turn at their configured speed and push a resting marble");
    const session = await startLevel(WINDMILLS_LEVEL), {driver, world, hostCommands} = session, tuning = driver.config.sweepers;
    for (const name of [BRIDGE_ARM.name, NORTH_ARM]) {
        const arm = armOf(world, name), before = driver.sweeperAngleRad(name);
        driver.step(TICKS_PER_SECOND);
        const turned = angleStep(before, driver.sweeperAngleRad(name)), expected = arm === undefined ? Number.NaN : sweeperRadiansPerSecond(tuning, arm);
        expect(Math.abs(turned - expected) < ANGLE_TOLERANCE_RAD, `${name} turns ${turned.toFixed(4)} rad in a second (${expected} configured)`);
    }
    expect(driver.stepUntil(() => Number.isNaN(sweeperCrossingZ(driver, BRIDGE_ARM, ON_THE_BRIDGE[0]))), "the bridge arm swings clear of the bridge");
    driver.placeMarble(ON_THE_BRIDGE, AT_REST);
    driver.step();
    const pushed = driver.stepUntil(() => {
        const marble = driver.marble();
        return Math.hypot(marble.x - ON_THE_BRIDGE[0], marble.z - ON_THE_BRIDGE[1]) > PUSHED_UNITS;
    });
    expect(pushed && hostCommands.playsOf(SWEEPER_SOUND).length > NO_PLAYS, "the arm comes round and pushes the resting marble with a thud");
    session.world.stop();
}

async function checkPalettes(): Promise<void> {
    log("--- each world paints its floors, walls and backdrop in its own palette, the title following the focused level");
    const session = await startCellsMarble(progressStore([], UNLOCKED_LEVELS)), {driver, world} = session;
    expect(await driver.titleLoaded(), "the title opens");
    expect(levelSetOf(driver.config, driver.state.levelIndex) === SECOND_WORLD, "the title names the last open level, in the second world");
    expectPalette(session, "the title", SECOND_WORLD);
    expect(driver.openLevelsPage(), "the Levels page opens");
    driver.press(Key.Left);
    driver.settleMenu();
    expect(levelSetOf(driver.config, driver.state.levelIndex) === FIRST_WORLD, "Left shows the first world and focuses one of its levels");
    expectPalette(session, "the title on the first world", FIRST_WORLD);
    driver.focusButton(MarbleMenuAction.CloseLevels);
    driver.press(Key.Right);
    driver.settleMenu();
    expect(levelSetOf(driver.config, driver.state.levelIndex) === FIRST_WORLD, "Right with Back focused leaves the last focused level alone");
    expectPalette(session, "the second world shown with Back focused", SECOND_WORLD);
    expect(driver.openFrontPage(), "Esc goes back to the front page");
    expectPalette(session, "the front page, on the world Continue plays", FIRST_WORLD);
    expect(await driver.startLevelFromTitle(SWITCHBACK_LEVEL), "Switchback starts from the title");
    expectPalette(session, "Switchback", SECOND_WORLD);
    expect(boardColorsOf(world).gates.size > NONE, "Switchback has gates to leave alone");
    loadMarbleLevel(world, FIRST_LEVEL);
    expect(await driver.levelLoaded(), "the first level loads");
    expectPalette(session, "the first level", FIRST_WORLD);
    world.stop();
}

async function checkOlderSave(): Promise<void> {
    log("--- a save from before the second world opens it and drops its shorter marathon runs");
    const levels = FIRST_WORLD_LEVEL_IDS.map(id => record(id, CLEARED_LEVEL_MS, NO_FALLS, MarbleMedal.None));
    const records = new Map(levels.map(level => [level.id, {bestTimeMs: level.bestTimeMs, fewestFalls: level.fewestFalls, bestMedal: level.bestMedal, mostGems: level.mostGems, topRuns: level.topRuns}]));
    const splitsMs = FIRST_WORLD_LEVEL_IDS.map((_, index) => (index + LEVEL_NUMBER_OFFSET) * OLD_MARATHON_SPLIT_MS);
    const oldRun = {timeMs: FIRST_WORLD_LEVEL_IDS.length * OLD_MARATHON_SPLIT_MS, falls: NO_FALLS, gems: STILL, run: FIRST_RUN, splitsMs};
    const data = {...noProgress(), records, unlocked: new Set(FIRST_WORLD_LEVEL_IDS.slice(LEVEL_NUMBER_OFFSET)), marathonRuns: [oldRun]};
    const session = await startCellsMarble(new MemorySaveDataStore([[PROGRESS_DOCUMENT.key, saveDocumentText(PROGRESS_DOCUMENT.version, PROGRESS_DOCUMENT.write!(data))]]));
    const {driver} = session, progress = marbleProgressOf(session.world).data;
    expect(await driver.titleLoaded(), "the title opens");
    expect(isLevelUnlocked(driver.config, progress, SWITCHBACK_LEVEL) && !isLevelUnlocked(driver.config, progress, THIN_ICE_LEVEL), "the level after the last cleared one is open, the next is still locked");
    expect(progress.marathonRuns.length === NO_RUNS, `a marathon over fewer levels is not kept as a record (${progress.marathonRuns.length})`);
    session.world.stop();
}

async function main(): Promise<void> {
    await checkSurfaces();
    await checkSwitchesAndGates();
    await checkSweepers();
    await checkPalettes();
    await checkOlderSave();
    finishMarbleTest("marble world 2");
}

void main();
