import {commandBufferOf, EntityQuery} from "../../src/engine/core";
import type {Entity, World} from "../../src/engine/core";
import {Key, NO_MODIFIERS, PointerButton} from "../../src/engine/input";
import type {Input, Modifiers} from "../../src/engine/input";
import {splitThemeOf, stackOfPanel, UiColorFieldState, UiColorPicker, UiDock, UiDockState, UiMenuState, UiRect, UiTabsState, UiTreeIndex, UiVectorFieldState} from "../../src/engine/ui";
import type {HashedDemo} from "./demoFrameHashLaunch";
import {HALF} from "../../src/engine/math/units";
import {PrefabSpawner, requirePrefab} from "../../src/engine/scene";
import {LocalPosition} from "../../src/engine/translation";
import {Enemy} from "../../demo/swarm/scripts/enemies/enemyComponents";
import {Ship} from "../../demo/swarm/scripts/player/shipComponents";
import {SWARM_CONFIG_FILE} from "../../demo/swarm/scripts/session";
import {SwarmConfig, SwarmState} from "../../demo/swarm/generated/resources";
import {TanksConfig, TanksState} from "../../demo/tanks/generated/resources";
import {NO_PLAYER, Tank, UNPROTECTED} from "../../demo/tanks/scripts/components";
import {MarblePhase, MarbleState} from "../../demo/marble/generated/resources";
import {Marble} from "../../demo/marble/scripts/components";
import {Velocity} from "../../src/engine/motion";
import {REACHED_UNITS, steeringKeys, steeringPush} from "./marble/driver";
import type {Waypoint} from "./marble/driver";
import {FIRST_ROLL_ROUTE} from "./marble/levelRoutes";

export const SHIFT: Modifiers = {...NO_MODIFIERS, shift: true};
export const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
export const ALT: Modifiers = {...NO_MODIFIERS, alt: true};

export class ScriptedInput {
    private held = new Set<Key>();

    public constructor(private readonly input: Input) {
    }

    public press(key: Key, modifiers: Modifiers = NO_MODIFIERS): void {
        this.input.enqueue({type: "keyDown", key, repeat: false, ...modifiers});
        this.held.add(key);
    }

    public repeat(key: Key, modifiers: Modifiers = NO_MODIFIERS): void {
        this.input.enqueue({type: "keyDown", key, repeat: true, ...modifiers});
    }

    public release(key: Key, modifiers: Modifiers = NO_MODIFIERS): void {
        this.input.enqueue({type: "keyUp", key, ...modifiers});
        this.held.delete(key);
    }

    public tap(key: Key, modifiers: Modifiers = NO_MODIFIERS): void {
        this.press(key, modifiers);
        this.release(key, modifiers);
    }

    public hold(keys: readonly Key[]): void {
        const next = new Set(keys);
        for (const key of [...this.held]) if (!next.has(key)) this.release(key);
        for (const key of next) if (!this.held.has(key)) this.press(key);
    }

    public pointerDown(button: PointerButton, x: number, y: number): void {
        this.input.enqueue({type: "pointerDown", button, x, y, ...NO_MODIFIERS});
    }

    public pointerMove(x: number, y: number): void {
        this.input.enqueue({type: "pointerMove", x, y, ...NO_MODIFIERS});
    }

    public pointerUp(button: PointerButton, x: number, y: number): void {
        this.input.enqueue({type: "pointerUp", button, x, y, ...NO_MODIFIERS});
    }

    public wheel(delta: number, x: number, y: number): void {
        this.input.enqueue({type: "wheel", delta, x, y, ...NO_MODIFIERS});
    }

    public typeText(text: string): void {
        for (const character of text) this.input.enqueue({type: "text", text: character});
    }

    public click(x: number, y: number, modifiers: Modifiers = NO_MODIFIERS): void {
        this.input.enqueue({type: "pointerMove", x, y, ...NO_MODIFIERS});
        this.input.enqueue({type: "pointerDown", button: PointerButton.Left, x, y, ...modifiers});
        this.input.enqueue({type: "pointerUp", button: PointerButton.Left, x, y, ...modifiers});
    }
}

export interface ScriptPhase {
    readonly segment: string;
    readonly ticks: number;
    readonly atStart?: (keys: ScriptedInput, world: World) => void;
    readonly eachTick?: (tick: number, keys: ScriptedInput, world: World) => void;
    readonly yieldsToPendingWork?: boolean;
}

const NEXT_TASK_DELAY_MS = 0;

export function pendingWorkSettled(): Promise<void> {
    return new Promise(done => setTimeout(done, NEXT_TASK_DELAY_MS));
}

const NO_KEYS: readonly Key[] = [];
const SINGLE_TICK = 1;
const SHORT_PAUSE_TICKS = 3;
const TOGGLE_TICKS = 5;

function tapping(segment: string, key: Key, ticks: number = SHORT_PAUSE_TICKS, modifiers: Modifiers = NO_MODIFIERS): ScriptPhase {
    return {segment, ticks, atStart: keys => keys.tap(key, modifiers)};
}

function pressedWithRepeats(segment: string, key: Key, repeats: number): ScriptPhase[] {
    const phases: ScriptPhase[] = [{segment, ticks: SINGLE_TICK, atStart: keys => keys.press(key)}];
    for (let i = 0; i < repeats; i++) phases.push({segment, ticks: SINGLE_TICK, atStart: keys => keys.repeat(key)});
    phases.push({segment, ticks: SINGLE_TICK, atStart: keys => keys.release(key)});
    return phases;
}

const SWARM_TITLE_TICKS = 3;
const SWARM_START_TICKS = 2;
const SWARM_INTERMISSION_TICKS = 120;
const SWARM_MOVE_STRIDE_TICKS = 20;
const SWARM_FIRE_SWEEP_TICKS = 6;
const SWARM_WAVE_TICKS = 840;
const SWARM_BOMB_TICKS: readonly number[] = [260, 420];
const SWARM_DRIFT_EVERY_TICKS = 90;
const SWARM_DRIFT_TICKS = 12;
const SWARM_LATE_TICKS = 300;
const SWARM_LATE_RESTART_TICK = 200;
const SWARM_LAST_LIFE = 1;
const SWARM_RAMMER_NAME = "SWARMER";
const SWARM_RAMMER_HIT_POINTS = 1000;
const SWARM_RAMMER_FIELD = "SwarmConfig.waves.enemies[SWARMER].prefab";
const NOT_INVULNERABLE_MS = 0;

const SWARM_MOVE_PATTERN: readonly (readonly Key[])[] = [[Key.D], [Key.D, Key.S], [Key.S], [Key.A], [Key.W, Key.A], NO_KEYS];
const SWARM_DRIFT_PATTERN: readonly (readonly Key[])[] = [[Key.A], [Key.W], [Key.D], [Key.S]];
const SWARM_FIRE_OCTANTS: readonly (readonly Key[])[] = [
    [Key.Right], [Key.Right, Key.Down], [Key.Down], [Key.Left, Key.Down],
    [Key.Left], [Key.Left, Key.Up], [Key.Up], [Key.Right, Key.Up],
];

function ramShipOnLastLife(world: World): void {
    world.resources.get(SwarmState).lives = SWARM_LAST_LIFE;
    let shipX = 0, shipY = 0;
    const ships = new EntityQuery(world, [Ship]);
    ships.stream({write: {ship: Ship}}).forEach(({ship}) => {
        ship.invulnerableRemainingMs = NOT_INVULNERABLE_MS;
        shipX = ship.xUnits;
        shipY = ship.yUnits;
    });
    ships.dispose();
    const rammer = world.resources.get(SwarmConfig).waves.enemies.find(enemy => enemy.name === SWARM_RAMMER_NAME)?.prefab;
    const spawned = world.resources.get(PrefabSpawner).spawn(commandBufferOf(world), requirePrefab(rammer, SWARM_RAMMER_FIELD, SWARM_CONFIG_FILE));
    spawned.rootComponent(Enemy).hitPoints = SWARM_RAMMER_HIT_POINTS;
    const position = spawned.rootComponent(LocalPosition);
    position.x = shipX;
    position.y = shipY;
}

function cycled<T>(items: readonly T[], tick: number, stride: number): T {
    return items[Math.floor(tick / stride) % items.length];
}

function swarmWaveKeys(tick: number): Key[] {
    const fire = cycled(SWARM_FIRE_OCTANTS, tick, SWARM_FIRE_SWEEP_TICKS);
    const drifting = tick % SWARM_DRIFT_EVERY_TICKS < SWARM_DRIFT_TICKS;
    const drift = drifting ? cycled(SWARM_DRIFT_PATTERN, tick, SWARM_DRIFT_EVERY_TICKS) : NO_KEYS;
    return [...fire, ...drift];
}

const SWARM_SCRIPT: readonly ScriptPhase[] = [
    {segment: "title", ticks: SWARM_TITLE_TICKS},
    tapping("title", Key.Tab, TOGGLE_TICKS),
    tapping("title", Key.Tab, TOGGLE_TICKS),
    {...tapping("start", Key.Enter, SWARM_START_TICKS), yieldsToPendingWork: true},
    {segment: "intermission", ticks: SWARM_INTERMISSION_TICKS, eachTick: (tick, keys) => keys.hold(cycled(SWARM_MOVE_PATTERN, tick, SWARM_MOVE_STRIDE_TICKS))},
    {
        segment: "wave",
        ticks: SWARM_WAVE_TICKS,
        eachTick: (tick, keys) => {
            keys.hold(swarmWaveKeys(tick));
            if (SWARM_BOMB_TICKS.includes(tick)) keys.tap(Key.Space);
        },
    },
    {
        segment: "late",
        ticks: SWARM_LATE_TICKS,
        atStart: (keys, world) => ramShipOnLastLife(world),
        eachTick: (tick, keys) => {
            keys.hold(swarmWaveKeys(tick));
            if (tick === SWARM_LATE_RESTART_TICK) keys.tap(Key.R);
        },
    },
    {segment: "late", ticks: SINGLE_TICK, atStart: keys => keys.hold(NO_KEYS)},
];

const TANKS_ATTRACT_TICKS = 240;
const TANKS_START_TICKS = 150;
const TANKS_DRIVE_STRIDE_TICKS = 25;
const TANKS_DRIVE_TICKS = 175;
const TANKS_FIRE_STRIDE_TICKS = 15;
const TANKS_FIRE_TICKS = 120;
const TANKS_KILL_TICKS = 90;
const TANKS_PAUSE_TICKS = 30;
const TANKS_RESUME_TICKS = 10;
const TANKS_STAGE_CLEAR_TICKS = 420;
const TANKS_GAME_OVER_TICKS = 150;
const TANKS_FIRST_SPAWN_POINT = 0;
const TANKS_KILL_TARGET_X = -20;
const TANKS_FACING_WEST = 8;

const TANKS_DRIVE_PATTERN: readonly (readonly Key[])[] = [[Key.W], [Key.W, Key.D], [Key.W], [Key.S], [Key.A], [Key.W, Key.A], NO_KEYS];
const TANKS_FIRE_PATTERN: readonly (readonly Key[])[] = [[Key.Space, Key.A], [Key.A], [Key.Space, Key.D], [Key.D]];

const PLAYER_TANKS = "player";
const BOT_TANKS = "bots";

type TankOwners = typeof PLAYER_TANKS | typeof BOT_TANKS;

function setTankKills(world: World, owners: TankOwners, kills: number): void {
    const tanks = new EntityQuery(world, [Tank]);
    tanks.stream({write: {tank: Tank}}).forEach(({tank}) => {
        if ((tank.playerNumber !== NO_PLAYER) === (owners === PLAYER_TANKS)) tank.kills = kills;
    });
    tanks.dispose();
}

function lineUpBotInFrontOfPlayer(world: World): void {
    const config = world.resources.get(TanksConfig), stage = config.stages[world.resources.get(TanksState).stage];
    const spawn = config.arenas[stage.arena].spawnPoints[TANKS_FIRST_SPAWN_POINT];
    let botPlaced = false;
    const tanks = new EntityQuery(world, [Tank, LocalPosition]);
    tanks.stream({write: {tank: Tank, position: LocalPosition}}).forEach(({tank, position}) => {
        const isPlayer = tank.playerNumber !== NO_PLAYER;
        if (!isPlayer && botPlaced) return;
        botPlaced ||= !isPlayer;
        position.x = isPlayer ? spawn.xUnits : TANKS_KILL_TARGET_X;
        position.y = spawn.yUnits;
        tank.heading = isPlayer ? spawn.heading : TANKS_FACING_WEST;
        tank.protectedUntilTick = UNPROTECTED;
    });
    tanks.dispose();
}

function stageTargetKills(world: World, owners: TankOwners): number {
    const stage = world.resources.get(TanksConfig).stages[world.resources.get(TanksState).stage];
    return owners === PLAYER_TANKS ? stage.killsToWin : stage.botKillsToWin;
}

const TANKS_SCRIPT: readonly ScriptPhase[] = [
    {segment: "attract", ticks: TANKS_ATTRACT_TICKS},
    tapping("title", Key.Down, TOGGLE_TICKS),
    tapping("title", Key.Up, TOGGLE_TICKS),
    {...tapping("start", Key.Enter, TANKS_START_TICKS), yieldsToPendingWork: true},
    {segment: "drive", ticks: TANKS_DRIVE_TICKS, eachTick: (tick, keys) => keys.hold(cycled(TANKS_DRIVE_PATTERN, tick, TANKS_DRIVE_STRIDE_TICKS))},
    {segment: "fire", ticks: TANKS_FIRE_TICKS, eachTick: (tick, keys) => keys.hold(cycled(TANKS_FIRE_PATTERN, tick, TANKS_FIRE_STRIDE_TICKS))},
    {segment: "kill", ticks: TANKS_KILL_TICKS, atStart: (_keys, world) => lineUpBotInFrontOfPlayer(world), eachTick: (_tick, keys) => keys.hold([Key.Space])},
    {segment: "pause", ticks: SINGLE_TICK, atStart: keys => keys.hold(NO_KEYS)},
    tapping("pause", Key.Escape, TANKS_PAUSE_TICKS),
    tapping("pause", Key.Down),
    tapping("pause", Key.Up),
    tapping("pause", Key.Escape, TANKS_RESUME_TICKS),
    {
        segment: "stageClear",
        ticks: TANKS_STAGE_CLEAR_TICKS,
        atStart: (_keys, world) => setTankKills(world, PLAYER_TANKS, stageTargetKills(world, PLAYER_TANKS)),
        yieldsToPendingWork: true,
    },
    {segment: "gameOver", ticks: TANKS_GAME_OVER_TICKS, atStart: (_keys, world) => setTankKills(world, BOT_TANKS, stageTargetKills(world, BOT_TANKS))},
];

const DEMO_2D_START_TICKS = 4;
const DEMO_2D_ARROW_REPEATS = 2;
const DEMO_2D_CAMERA_REPEATS = 3;
const DEMO_2D_SPAWN_TICKS = 10;
const DEMO_2D_FADE_TICKS = 150;
const DEMO_2D_CAVE_LOAD_TICKS = 10;
const DEMO_2D_CAVE_WALK_TICKS = 90;
const DEMO_2D_CAVE_DIG_TICKS = 15;

const DEMO_2D_SCRIPT: readonly ScriptPhase[] = [
    {segment: "start", ticks: DEMO_2D_START_TICKS},
    tapping("spawn", Key.Space, DEMO_2D_SPAWN_TICKS),
    ...pressedWithRepeats("player", Key.Up, DEMO_2D_ARROW_REPEATS),
    tapping("player", Key.Right),
    tapping("player", Key.Down),
    tapping("player", Key.Down),
    tapping("player", Key.Left, SHORT_PAUSE_TICKS, SHIFT),
    ...pressedWithRepeats("camera", Key.W, DEMO_2D_CAMERA_REPEATS),
    tapping("camera", Key.A),
    tapping("camera", Key.S),
    tapping("camera", Key.D, SHORT_PAUSE_TICKS, SHIFT),
    tapping("spawn", Key.Space, DEMO_2D_SPAWN_TICKS),
    tapping("toggles", Key.Backspace, TOGGLE_TICKS),
    tapping("toggles", Key.Backspace, TOGGLE_TICKS),
    tapping("toggles", Key.H, TOGGLE_TICKS),
    tapping("toggles", Key.H, TOGGLE_TICKS),
    tapping("toggles", Key.Tab, TOGGLE_TICKS),
    tapping("toggles", Key.Tab, TOGGLE_TICKS),
    tapping("toggles", Key.Enter, TOGGLE_TICKS),
    tapping("toggles", Key.Enter, TOGGLE_TICKS),
    {segment: "fade", ticks: DEMO_2D_FADE_TICKS},
    {segment: "cave", ticks: DEMO_2D_CAVE_LOAD_TICKS, yieldsToPendingWork: true, atStart: keys => keys.tap(Key.C)},
    {segment: "cave", ticks: DEMO_2D_CAVE_WALK_TICKS, atStart: keys => keys.press(Key.Right)},
    {segment: "cave", ticks: DEMO_2D_CAVE_WALK_TICKS, atStart: keys => keys.press(Key.Down)},
    tapping("cave", Key.E, DEMO_2D_CAVE_DIG_TICKS),
    tapping("cave", Key.E, DEMO_2D_CAVE_DIG_TICKS),
    tapping("cave", Key.E, DEMO_2D_CAVE_DIG_TICKS),
];

const DEMO_3D_START_TICKS = 4;
const DEMO_3D_ROTATE_REPEATS = 3;
const DEMO_3D_MOVE_REPEATS = 4;
const DEMO_3D_IDLE_TICKS = 20;
const DEMO_3D_DROP_PAUSE_TICKS = 10;
const DEMO_3D_FALL_TICKS = 90;
const LOOK_START_X = 10, LOOK_START_Y = 10;
const LOOK_MID_X = 14, LOOK_MID_Y = 10;
const LOOK_END_X = 18, LOOK_END_Y = 12;
const WHEEL_AWAY = 1;
const WHEEL_TOWARD = -1;

const DEMO_3D_SCRIPT: readonly ScriptPhase[] = [
    {segment: "start", ticks: DEMO_3D_START_TICKS},
    tapping("spawn", Key.N),
    tapping("spawn", Key.Space),
    tapping("spawn", Key.N),
    tapping("spawn", Key.Space),
    tapping("spawn", Key.Space),
    ...pressedWithRepeats("models", Key.Up, DEMO_3D_ROTATE_REPEATS),
    ...pressedWithRepeats("models", Key.Left, DEMO_3D_ROTATE_REPEATS),
    tapping("models", Key.BracketRight),
    tapping("models", Key.BracketRight),
    tapping("models", Key.BracketLeft),
    ...pressedWithRepeats("camera", Key.W, DEMO_3D_MOVE_REPEATS),
    tapping("camera", Key.A),
    tapping("camera", Key.Q),
    tapping("camera", Key.E, SHORT_PAUSE_TICKS, SHIFT),
    tapping("camera", Key.S),
    tapping("camera", Key.D),
    tapping("camera", Key.Z),
    tapping("camera", Key.X),
    tapping("camera", Key.X),
    {segment: "look", ticks: SINGLE_TICK, atStart: keys => keys.pointerDown(PointerButton.Left, LOOK_START_X, LOOK_START_Y)},
    {segment: "look", ticks: SINGLE_TICK, atStart: keys => keys.pointerMove(LOOK_MID_X, LOOK_MID_Y)},
    {segment: "look", ticks: SINGLE_TICK, atStart: keys => keys.pointerMove(LOOK_END_X, LOOK_END_Y)},
    {segment: "look", ticks: SINGLE_TICK, atStart: keys => keys.pointerUp(PointerButton.Left, LOOK_END_X, LOOK_END_Y)},
    {segment: "look", ticks: SINGLE_TICK, atStart: keys => keys.pointerMove(LOOK_START_X, LOOK_START_Y)},
    {segment: "look", ticks: SINGLE_TICK, atStart: keys => keys.pointerDown(PointerButton.Right, LOOK_START_X, LOOK_START_Y)},
    {segment: "look", ticks: SINGLE_TICK, atStart: keys => keys.pointerMove(LOOK_MID_X, LOOK_MID_Y)},
    {segment: "look", ticks: SINGLE_TICK, atStart: keys => keys.pointerUp(PointerButton.Right, LOOK_MID_X, LOOK_MID_Y)},
    {segment: "look", ticks: SHORT_PAUSE_TICKS, atStart: keys => keys.wheel(WHEEL_AWAY, LOOK_MID_X, LOOK_MID_Y)},
    {segment: "look", ticks: SHORT_PAUSE_TICKS, atStart: keys => keys.wheel(WHEEL_TOWARD, LOOK_MID_X, LOOK_MID_Y)},
    tapping("sun", Key.I),
    tapping("sun", Key.J),
    tapping("sun", Key.K),
    tapping("sun", Key.L),
    tapping("sun", Key.L),
    tapping("render", Key.Num2),
    tapping("render", Key.T),
    tapping("render", Key.F),
    tapping("render", Key.Minus),
    tapping("render", Key.Equal),
    tapping("render", Key.Equal),
    tapping("render", Key.B),
    tapping("render", Key.M),
    tapping("render", Key.O),
    tapping("render", Key.H),
    tapping("render", Key.P),
    tapping("render", Key.H),
    tapping("render", Key.V),
    tapping("render", Key.V),
    tapping("render", Key.Y),
    tapping("render", Key.Num3),
    tapping("render", Key.T),
    tapping("despawn", Key.Backspace),
    tapping("hud", Key.Tab, TOGGLE_TICKS),
    tapping("hud", Key.Tab, TOGGLE_TICKS),
    tapping("reload", Key.R),
    tapping("reload", Key.N),
    tapping("reload", Key.Space),
    {segment: "idle", ticks: DEMO_3D_IDLE_TICKS},
    tapping("drop", Key.Enter, DEMO_3D_DROP_PAUSE_TICKS),
    tapping("drop", Key.Enter, DEMO_3D_DROP_PAUSE_TICKS),
    tapping("drop", Key.Enter, DEMO_3D_DROP_PAUSE_TICKS),
    {segment: "drop", ticks: DEMO_3D_FALL_TICKS},
];

interface TreeRowSpot {
    readonly share: number;
    readonly within: number;
}

const HALF_ROW = 0.5;
const ROW_TOP_EDGE = 0.1;
const LIST_BORDER_SIDES = 2;
const ONE_ROW = 1;
const WIDGETS_START_TICKS = 8;
const WIDGETS_ROWS_LIST = "galleryRows";
const WIDGETS_TREE = "galleryTree";
const WIDGETS_DOCK = "galleryDock";
const WIDGETS_LIST_BORDER = 1;
const WIDGETS_ROW_COLUMN = 9;
const WIDGETS_ROW = 2;
const WIDGETS_OTHER_ROW = 4;
const WIDGETS_WHEEL_DOWN = -3;
const WIDGETS_SETTLE_TICKS = 10;
const WIDGETS_TYPED_PREFIX = "row 5";
const WIDGETS_TREE_COLUMN = 10;
const WIDGETS_DRAGGED_ROW: TreeRowSpot = {share: 0.2, within: HALF_ROW};
const WIDGETS_ONTO_ROW: TreeRowSpot = {share: 0.28, within: HALF_ROW};
const WIDGETS_REORDERED_ROW: TreeRowSpot = {share: 0.48, within: HALF_ROW};
const WIDGETS_ROW_TOP_EDGE: TreeRowSpot = {share: 0.37, within: ROW_TOP_EDGE};
const WIDGETS_CANCELLED_ROW: TreeRowSpot = {share: 0.35, within: HALF_ROW};
const WIDGETS_CANCEL_OVER_ROW: TreeRowSpot = {share: 0.42, within: HALF_ROW};
const WIDGETS_RENAMED_LABEL = "renamed node";
const WIDGETS_VIEW_TITLE_X = 16;
const WIDGETS_TITLE_Y = 0.5;
const WIDGETS_VIEW_MENU_X = 18;
const WIDGETS_WORD_WRAP_ITEM = "Word Wrap";
const WIDGETS_ZOOM_ITEM = "Zoom";
const WIDGETS_HOVER_OPEN_TICKS = 24;
const WIDGETS_CONTEXT_ROW: TreeRowSpot = {share: 0.08, within: HALF_ROW};

const WIDGETS_ROWS_PANEL = "rows";
const WIDGETS_CONSOLE_PANEL = "console";
const WIDGETS_HIERARCHY_PANEL = "hierarchy";
const WIDGETS_INSPECTOR_PANEL = "inspector";
const WIDGETS_CLOSE_COLUMNS_FROM_RIGHT = 1.5;
const WIDGETS_SPLITTER_DRAG: readonly number[] = [3, 6];
const WIDGETS_EDGE_ROWS_UP = 3.5;
const WIDGETS_TAB_DRAG_TICKS = 2;
const WIDGETS_DOCK_SETTLE_TICKS = 4;
const WIDGETS_BLUEPRINTS_BUTTON = "blueprintsButton";
const WIDGETS_BLUEPRINTS_SLIDER = "blueprintsSlider";
const WIDGETS_BLUEPRINTS_TWEEN_TICKS = 24;
const WIDGETS_BLUEPRINTS_SLIDER_SHARE = 0.3;
const DOUBLE_CLICK_CLICKS = 2;

const WIDGETS_TYPED_POSITION = "1.5";
const WIDGETS_SCRUBBED_VECTOR = "inspectorRotation";
const WIDGETS_SCRUBBED_AXIS = 1;
const WIDGETS_SCRUB_UNITS: readonly number[] = [4, 9];

const WIDGETS_COLOR_FIELD = "inspectorTint";
const WIDGETS_TYPED_HEX = "#3a7";
const COLOR_PICKER_PART_INSET = 1;
const BOTH_SIDES = 2;

interface ScreenPoint {
    readonly x: number;
    readonly y: number;
}

interface PickerSpot {
    readonly across: number;
    readonly down: number;
}

type PickerPartName = "square" | "strip";

const WIDGETS_SQUARE_DRAG: readonly PickerSpot[] = [{across: 0.25, down: 0.25}, {across: 0.75, down: 0.5}, {across: 0.6, down: 0.85}];
const WIDGETS_HUE_DRAG: readonly PickerSpot[] = [{across: HALF, down: 0.2}, {across: HALF, down: HALF}, {across: HALF, down: 0.7}];

function namedUiEntity(world: World, name: string): Entity | undefined {
    const entityManager = world.entityManager;
    return world.resources.get(UiTreeIndex).entities.find(entity => entityManager.nameOf(entity) === name);
}

function colorFieldCentre(world: World): ScreenPoint {
    const field = namedUiEntity(world, WIDGETS_COLOR_FIELD);
    const rect = field === undefined ? undefined : world.entityManager.getComponent<UiRect>(field, UiRect);
    if (rect === undefined) throw new Error(`no laid-out ${WIDGETS_COLOR_FIELD}`);
    return {x: rect.x + rect.width * HALF, y: rect.y + rect.height * HALF};
}

function pickerPartPoint(world: World, part: PickerPartName, spot: PickerSpot): ScreenPoint {
    const entityManager = world.entityManager;
    const field = namedUiEntity(world, WIDGETS_COLOR_FIELD);
    const popup = field === undefined ? undefined : entityManager.getComponent<UiColorFieldState>(field, UiColorFieldState)?.popup;
    const picker = popup === undefined ? undefined : entityManager.getComponent<UiColorPicker>(popup, UiColorPicker);
    const rect = picker === undefined ? undefined : entityManager.getComponent<UiRect>(picker[part], UiRect);
    if (rect === undefined) throw new Error(`no laid-out colour picker ${part} for ${WIDGETS_COLOR_FIELD}`);
    const inset = COLOR_PICKER_PART_INSET, width = rect.width - BOTH_SIDES * inset, height = rect.height - BOTH_SIDES * inset;
    return {x: rect.x + inset + spot.across * width, y: rect.y + inset + spot.down * height};
}

function colorFieldClick(segment: string): ScriptPhase[] {
    return [
        {segment, ticks: SINGLE_TICK, atStart: (keys, world) => {
            const {x, y} = colorFieldCentre(world);
            keys.pointerMove(x, y);
            keys.pointerDown(PointerButton.Left, x, y);
        }},
        {segment, ticks: SHORT_PAUSE_TICKS, atStart: (keys, world) => {
            const {x, y} = colorFieldCentre(world);
            keys.pointerUp(PointerButton.Left, x, y);
        }},
    ];
}

function pickerDrag(segment: string, part: PickerPartName, spots: readonly PickerSpot[]): ScriptPhase[] {
    const pressing: ScriptPhase = {segment, ticks: SINGLE_TICK, atStart: (keys, world) => {
        const {x, y} = pickerPartPoint(world, part, spots[0]);
        keys.pointerMove(x, y);
        keys.pointerDown(PointerButton.Left, x, y);
    }};
    const dragging = spots.slice(1).map((spot): ScriptPhase => ({segment, ticks: SHORT_PAUSE_TICKS, atStart: (keys, world) => {
        const {x, y} = pickerPartPoint(world, part, spot);
        keys.pointerMove(x, y);
    }}));
    const releasing: ScriptPhase = {segment, ticks: SHORT_PAUSE_TICKS, atStart: (keys, world) => {
        const {x, y} = pickerPartPoint(world, part, spots[spots.length - 1]);
        keys.pointerUp(PointerButton.Left, x, y);
    }};
    return [pressing, ...dragging, releasing];
}

function vectorLabelCentre(world: World, vectorName: string, axis: number): ScreenPoint {
    const entityManager = world.entityManager;
    const vector = namedUiEntity(world, vectorName);
    const label = vector === undefined ? undefined : entityManager.getComponent<UiVectorFieldState>(vector, UiVectorFieldState)?.labels[axis];
    const rect = label === undefined ? undefined : entityManager.getComponent<UiRect>(label, UiRect);
    if (rect === undefined) throw new Error(`no laid-out label for axis ${axis} of ${vectorName}`);
    return {x: rect.x + rect.width * HALF, y: rect.y + rect.height * HALF};
}

function vectorLabelScrub(segment: string, vectorName: string, axis: number): ScriptPhase[] {
    const pressing: ScriptPhase = {
        segment,
        ticks: SINGLE_TICK,
        atStart: (keys, world) => {
            const {x, y} = vectorLabelCentre(world, vectorName, axis);
            keys.pointerMove(x, y);
            keys.pointerDown(PointerButton.Left, x, y);
        },
    };
    const dragging = WIDGETS_SCRUB_UNITS.map((units): ScriptPhase => ({
        segment,
        ticks: SHORT_PAUSE_TICKS,
        atStart: (keys, world) => {
            const {x, y} = vectorLabelCentre(world, vectorName, axis);
            keys.pointerMove(x + units, y);
        },
    }));
    const releasing: ScriptPhase = {
        segment,
        ticks: SHORT_PAUSE_TICKS,
        atStart: (keys, world) => {
            const {x, y} = vectorLabelCentre(world, vectorName, axis);
            keys.pointerUp(PointerButton.Left, x + WIDGETS_SCRUB_UNITS[WIDGETS_SCRUB_UNITS.length - 1], y);
        },
    };
    return [pressing, ...dragging, releasing];
}

type PointAt = (world: World) => ScreenPoint;

function laidOutRect(world: World, entity: Entity | undefined, label: string): UiRect {
    const rect = entity === undefined ? undefined : world.entityManager.getComponent<UiRect>(entity, UiRect);
    if (rect === undefined) throw new Error(`no laid-out ${label}`);
    return rect;
}

function listPoint(world: World, name: string, column: number, row: number): ScreenPoint {
    const rect = laidOutRect(world, namedUiEntity(world, name), name);
    return {x: rect.x + column, y: rect.y + WIDGETS_LIST_BORDER + row};
}

function rowsPoint(row: number): PointAt {
    return world => listPoint(world, WIDGETS_ROWS_LIST, WIDGETS_ROW_COLUMN, row);
}

function treeRowOf(world: World, spot: TreeRowSpot): number {
    const rect = laidOutRect(world, namedUiEntity(world, WIDGETS_TREE), WIDGETS_TREE);
    const rows = Math.max(ONE_ROW, Math.floor(rect.height - LIST_BORDER_SIDES * WIDGETS_LIST_BORDER));
    return Math.floor(spot.share * rows);
}

function treePoint(spot: TreeRowSpot): PointAt {
    return world => listPoint(world, WIDGETS_TREE, WIDGETS_TREE_COLUMN, treeRowOf(world, spot) + spot.within);
}

function treePointBelow(spot: TreeRowSpot, above: TreeRowSpot): PointAt {
    return world => listPoint(world, WIDGETS_TREE, WIDGETS_TREE_COLUMN, Math.max(treeRowOf(world, spot), treeRowOf(world, above) + ONE_ROW) + spot.within);
}

function openMenuRowCentreY(world: World, label: string): number {
    const entityManager = world.entityManager;
    for (const entity of world.resources.get(UiTreeIndex).entities) {
        const state = entityManager.getComponent<UiMenuState>(entity, UiMenuState);
        const index = state === undefined ? -1 : state.builtItems.findIndex(item => item.label === label);
        if (state === undefined || index < 0) continue;
        const rect = laidOutRect(world, state.rows[index], `${label} menu row`);
        return rect.y + rect.height * HALF;
    }
    throw new Error(`no open menu shows ${label}`);
}

function openMenuRowPoint(label: string): PointAt {
    return world => ({x: WIDGETS_VIEW_MENU_X, y: openMenuRowCentreY(world, label)});
}

function dockStateOf(world: World): {readonly dock: Entity, readonly state: UiDockState} {
    const dock = namedUiEntity(world, WIDGETS_DOCK);
    const state = dock === undefined ? undefined : world.entityManager.getComponent<UiDockState>(dock, UiDockState);
    if (dock === undefined || state === undefined) throw new Error(`no ${WIDGETS_DOCK}`);
    return {dock, state};
}

function panelStack(world: World, panel: string): {readonly stack: Entity, readonly index: number} {
    const {dock, state} = dockStateOf(world);
    const layout = world.entityManager.getComponent<UiDock>(dock, UiDock)!.layout;
    const stack = stackOfPanel(layout, panel);
    const entity = stack === undefined ? undefined : state.nodes.get(stack.id);
    if (stack === undefined || entity === undefined) throw new Error(`no open ${panel} panel in ${WIDGETS_DOCK}`);
    return {stack: entity, index: stack.panels.indexOf(panel)};
}

function namedRectPoint(name: string, across: number): PointAt {
    return world => {
        const rect = laidOutRect(world, namedUiEntity(world, name), name);
        return {x: rect.x + rect.width * across, y: rect.y + rect.height * HALF};
    };
}

function tabRect(world: World, panel: string): UiRect {
    const {stack, index} = panelStack(world, panel);
    return laidOutRect(world, world.entityManager.getComponent<UiTabsState>(stack, UiTabsState)?.titles[index], `${panel} tab`);
}

function tabCentre(panel: string): PointAt {
    return world => {
        const rect = tabRect(world, panel);
        return {x: rect.x + rect.width * HALF, y: rect.y + rect.height * HALF};
    };
}

function tabClosePoint(panel: string): PointAt {
    return world => {
        const rect = tabRect(world, panel);
        return {x: rect.x + rect.width - WIDGETS_CLOSE_COLUMNS_FROM_RIGHT, y: rect.y + rect.height * HALF};
    };
}

function stackRect(world: World, panel: string): UiRect {
    return laidOutRect(world, panelStack(world, panel).stack, `${panel} stack`);
}

function stackCentre(panel: string): PointAt {
    return world => {
        const rect = stackRect(world, panel);
        return {x: rect.x + rect.width * HALF, y: rect.y + rect.height * HALF};
    };
}

function stackBottomEdge(panel: string): PointAt {
    return world => {
        const rect = stackRect(world, panel);
        return {x: rect.x + rect.width * HALF, y: rect.y + rect.height - WIDGETS_EDGE_ROWS_UP};
    };
}

function splitterAfter(panel: string, shift: number): PointAt {
    return world => {
        const rect = stackRect(world, panel);
        return {x: rect.x + rect.width + splitThemeOf(world).thickness * HALF + shift, y: rect.y + rect.height * HALF};
    };
}

function clickAt(segment: string, at: PointAt, button: PointerButton = PointerButton.Left, ticks: number = SHORT_PAUSE_TICKS): ScriptPhase {
    return {
        segment,
        ticks,
        atStart: (keys, world) => {
            const {x, y} = at(world);
            keys.pointerMove(x, y);
            keys.pointerDown(button, x, y);
            keys.pointerUp(button, x, y);
        },
    };
}

function doubleClickAt(segment: string, at: PointAt, ticks: number = SHORT_PAUSE_TICKS): ScriptPhase {
    return {
        segment,
        ticks,
        atStart: (keys, world) => {
            const {x, y} = at(world);
            keys.pointerMove(x, y);
            for (let click = 0; click < DOUBLE_CLICK_CLICKS; click++) {
                keys.pointerDown(PointerButton.Left, x, y);
                keys.pointerUp(PointerButton.Left, x, y);
            }
        },
    };
}

function pointerDrag(segment: string, from: PointAt, path: readonly PointAt[], ticksPerStep: number = SHORT_PAUSE_TICKS): ScriptPhase[] {
    return [
        {segment, ticks: SINGLE_TICK, atStart: (keys, world) => {
            const {x, y} = from(world);
            keys.pointerMove(x, y);
            keys.pointerDown(PointerButton.Left, x, y);
        }},
        ...path.map((at): ScriptPhase => ({segment, ticks: ticksPerStep, atStart: (keys, world) => {
            const {x, y} = at(world);
            keys.pointerMove(x, y);
        }})),
    ];
}

function pointerRelease(segment: string, at: PointAt, ticks: number = SHORT_PAUSE_TICKS): ScriptPhase {
    return {segment, ticks, atStart: (keys, world) => {
        const {x, y} = at(world);
        keys.pointerUp(PointerButton.Left, x, y);
    }};
}

function treeDrag(segment: string, from: PointAt, to: PointAt): ScriptPhase[] {
    return pointerDrag(segment, from, [to]);
}

function treeRelease(segment: string, at: PointAt): ScriptPhase {
    return pointerRelease(segment, at);
}

function frozenPoint(at: PointAt): {readonly at: PointAt, readonly freeze: (world: World) => void} {
    let frozen: ScreenPoint | undefined;
    return {
        at: world => frozen ?? at(world),
        freeze: world => {
            frozen = at(world);
        },
    };
}

function splitterDrag(segment: string, panel: string): ScriptPhase[] {
    const start = frozenPoint(splitterAfter(panel, 0));
    const moved = (shift: number): PointAt => world => ({x: start.at(world).x + shift, y: start.at(world).y});
    return [
        {segment, ticks: 0, atStart: (_keys, world) => start.freeze(world)},
        ...pointerDrag(segment, start.at, WIDGETS_SPLITTER_DRAG.map(moved)),
        pointerRelease(segment, moved(WIDGETS_SPLITTER_DRAG[WIDGETS_SPLITTER_DRAG.length - 1])),
    ];
}

function tabDrag(segment: string, panel: string, to: PointAt): ScriptPhase[] {
    const target = frozenPoint(to);
    return [
        {segment, ticks: 0, atStart: (_keys, world) => target.freeze(world)},
        ...pointerDrag(segment, tabCentre(panel), [target.at, target.at], WIDGETS_TAB_DRAG_TICKS),
    ];
}

const WIDGETS_SCRIPT: readonly ScriptPhase[] = [
    {segment: "dockInitial", ticks: WIDGETS_START_TICKS},
    tapping("keys", Key.Down),
    tapping("keys", Key.Down),
    tapping("keys", Key.Down, SHORT_PAUSE_TICKS, SHIFT),
    tapping("keys", Key.Down, SHORT_PAUSE_TICKS, SHIFT),
    tapping("keys", Key.Down, SHORT_PAUSE_TICKS, CTRL),
    tapping("keys", Key.Space, SHORT_PAUSE_TICKS, CTRL),
    tapping("keys", Key.PageDown),
    tapping("keys", Key.Enter),
    tapping("jumps", Key.End),
    tapping("jumps", Key.Home),
    {segment: "jumps", ticks: SHORT_PAUSE_TICKS, atStart: keys => keys.typeText(WIDGETS_TYPED_PREFIX)},
    {segment: "pointer", ticks: SHORT_PAUSE_TICKS, atStart: (keys, world) => {
        const {x, y} = rowsPoint(WIDGETS_ROW)(world);
        keys.wheel(WIDGETS_WHEEL_DOWN, x, y);
    }},
    clickAt("pointer", rowsPoint(WIDGETS_ROW)),
    {segment: "pointer", ticks: SHORT_PAUSE_TICKS, atStart: (keys, world) => {
        const {x, y} = rowsPoint(WIDGETS_OTHER_ROW)(world);
        keys.click(x, y, SHIFT);
    }},
    clickAt("pointer", rowsPoint(WIDGETS_ROW), PointerButton.Left, SINGLE_TICK),
    clickAt("pointer", rowsPoint(WIDGETS_ROW)),
    tapping("all", Key.A, SHORT_PAUSE_TICKS, CTRL),
    {segment: "all", ticks: WIDGETS_SETTLE_TICKS},
    tapping("tree", Key.Tab),
    tapping("tree", Key.Down),
    tapping("tree", Key.Right),
    tapping("tree", Key.Down),
    tapping("tree", Key.Right),
    tapping("tree", Key.Left),
    tapping("tree", Key.Left),
    ...treeDrag("drag", treePoint(WIDGETS_DRAGGED_ROW), treePointBelow(WIDGETS_ONTO_ROW, WIDGETS_DRAGGED_ROW)),
    treeRelease("drag", treePointBelow(WIDGETS_ONTO_ROW, WIDGETS_DRAGGED_ROW)),
    ...treeDrag("reorder", treePoint(WIDGETS_REORDERED_ROW), treePoint(WIDGETS_ROW_TOP_EDGE)),
    treeRelease("reorder", treePoint(WIDGETS_ROW_TOP_EDGE)),
    ...treeDrag("dragCancel", treePoint(WIDGETS_CANCELLED_ROW), treePointBelow(WIDGETS_CANCEL_OVER_ROW, WIDGETS_CANCELLED_ROW)),
    tapping("dragCancel", Key.Escape),
    treeRelease("dragCancel", treePointBelow(WIDGETS_CANCEL_OVER_ROW, WIDGETS_CANCELLED_ROW)),
    tapping("rename", Key.F2),
    {segment: "rename", ticks: SHORT_PAUSE_TICKS, atStart: keys => keys.typeText(WIDGETS_RENAMED_LABEL)},
    tapping("rename", Key.Enter),
    tapping("rename", Key.F2),
    tapping("rename", Key.Escape),
    tapping("keyMove", Key.Up, SHORT_PAUSE_TICKS, ALT),
    tapping("keyMove", Key.Up, SHORT_PAUSE_TICKS, ALT),
    tapping("keyMove", Key.Down, SHORT_PAUSE_TICKS, ALT),
    tapping("menuOpen", Key.F10),
    tapping("menuOpen", Key.Right),
    tapping("menuOpen", Key.Down),
    tapping("menuOpen", Key.Left),
    tapping("submenu", Key.Down),
    tapping("submenu", Key.Down),
    tapping("submenu", Key.Right),
    tapping("submenu", Key.End),
    tapping("submenu", Key.Right),
    tapping("menuChoose", Key.Down),
    tapping("menuChoose", Key.Enter),
    {segment: "menuPointer", ticks: SHORT_PAUSE_TICKS, atStart: keys => keys.click(WIDGETS_VIEW_TITLE_X, WIDGETS_TITLE_Y)},
    {segment: "menuPointer", ticks: WIDGETS_HOVER_OPEN_TICKS, atStart: (keys, world) => {
        const {x, y} = openMenuRowPoint(WIDGETS_ZOOM_ITEM)(world);
        keys.pointerMove(x, y);
    }},
    {segment: "menuPointer", ticks: SHORT_PAUSE_TICKS, atStart: (keys, world) => {
        const {x, y} = openMenuRowPoint(WIDGETS_WORD_WRAP_ITEM)(world);
        keys.click(x, y);
    }},
    {segment: "menuPointer", ticks: SHORT_PAUSE_TICKS, atStart: keys => keys.click(WIDGETS_VIEW_TITLE_X, WIDGETS_TITLE_Y)},
    tapping("menuPointer", Key.Escape),
    tapping("menuPointer", Key.Escape),
    clickAt("contextMenu", treePoint(WIDGETS_CONTEXT_ROW), PointerButton.Right),
    tapping("contextMenu", Key.End),
    tapping("contextMenu", Key.Right),
    tapping("contextMenu", Key.Enter),
    tapping("contextMenu", Key.F10, SHORT_PAUSE_TICKS, SHIFT),
    tapping("contextMenu", Key.Escape),
    tapping("inspector", Key.F4, WIDGETS_DOCK_SETTLE_TICKS),
    tapping("inspector", Key.F4, WIDGETS_DOCK_SETTLE_TICKS),
    tapping("vectorType", Key.Tab),
    {segment: "vectorType", ticks: SHORT_PAUSE_TICKS, atStart: keys => keys.typeText(WIDGETS_TYPED_POSITION)},
    tapping("vectorType", Key.Enter),
    tapping("vectorStep", Key.Up),
    tapping("vectorStep", Key.Up, SHORT_PAUSE_TICKS, SHIFT),
    tapping("vectorStep", Key.Tab),
    tapping("vectorStep", Key.Down),
    ...vectorLabelScrub("vectorScrub", WIDGETS_SCRUBBED_VECTOR, WIDGETS_SCRUBBED_AXIS),
    ...colorFieldClick("colorOpen"),
    ...pickerDrag("colorSquare", "square", WIDGETS_SQUARE_DRAG),
    ...pickerDrag("colorHue", "strip", WIDGETS_HUE_DRAG),
    tapping("colorHex", Key.Tab),
    {segment: "colorHex", ticks: SHORT_PAUSE_TICKS, atStart: keys => keys.typeText(WIDGETS_TYPED_HEX)},
    tapping("colorHex", Key.Enter),
    ...colorFieldClick("colorRevert"),
    tapping("colorRevert", Key.Down, SHORT_PAUSE_TICKS, SHIFT),
    tapping("colorRevert", Key.Escape),
    clickAt("tabSwitch", tabCentre(WIDGETS_CONSOLE_PANEL)),
    tapping("tabSwitch", Key.Left),
    tapping("tabSwitch", Key.Right),
    ...splitterDrag("splitterDrag", WIDGETS_ROWS_PANEL),
    tapping("splitterKeys", Key.Right, SHORT_PAUSE_TICKS, SHIFT),
    tapping("splitterKeys", Key.Left),
    tapping("splitterKeys", Key.Tab),
    tapping("splitterKeys", Key.Left, SHORT_PAUSE_TICKS, SHIFT),
    tapping("splitterKeys", Key.Right),
    doubleClickAt("maximise", tabCentre(WIDGETS_HIERARCHY_PANEL)),
    doubleClickAt("maximise", tabCentre(WIDGETS_HIERARCHY_PANEL)),
    clickAt("tabClose", tabClosePoint(WIDGETS_CONSOLE_PANEL), PointerButton.Left, WIDGETS_DOCK_SETTLE_TICKS),
    tapping("tabReopen", Key.F10),
    tapping("tabReopen", Key.Right),
    tapping("tabReopen", Key.Right),
    tapping("tabReopen", Key.Down),
    tapping("tabReopen", Key.End),
    tapping("tabReopen", Key.Enter, WIDGETS_DOCK_SETTLE_TICKS),
    ...tabDrag("tabDock", WIDGETS_CONSOLE_PANEL, stackBottomEdge(WIDGETS_HIERARCHY_PANEL)),
    pointerRelease("tabDock", stackBottomEdge(WIDGETS_HIERARCHY_PANEL), WIDGETS_DOCK_SETTLE_TICKS),
    ...tabDrag("tabDragCancel", WIDGETS_ROWS_PANEL, stackCentre(WIDGETS_INSPECTOR_PANEL)),
    tapping("tabDragCancel", Key.Escape),
    pointerRelease("tabDragCancel", stackCentre(WIDGETS_INSPECTOR_PANEL), WIDGETS_DOCK_SETTLE_TICKS),
    tapping("blueprintsOpen", Key.F3, WIDGETS_DOCK_SETTLE_TICKS),
    clickAt("blueprintsSlide", namedRectPoint(WIDGETS_BLUEPRINTS_BUTTON, HALF), PointerButton.Left, WIDGETS_BLUEPRINTS_TWEEN_TICKS),
    clickAt("blueprintsSlideBack", namedRectPoint(WIDGETS_BLUEPRINTS_BUTTON, HALF), PointerButton.Left, WIDGETS_BLUEPRINTS_TWEEN_TICKS),
    clickAt("blueprintsSlider", namedRectPoint(WIDGETS_BLUEPRINTS_SLIDER, WIDGETS_BLUEPRINTS_SLIDER_SHARE)),
];

const MARBLE_TITLE_TICKS = 30;
const MARBLE_ATTRACT_TICKS = 660;
const MARBLE_WAKE_TICKS = 10;
const MARBLE_START_TICKS = 60;
const MARBLE_ROLL_TICKS = 300;
const MARBLE_PAUSE_TICKS = 30;
const MARBLE_RESUME_TICKS = 10;
const MARBLE_GOAL_TICKS = 840;
const FIRST_WAYPOINT = 0;
const NEXT_WAYPOINT = 1;

class RoutePilot {
    private waypoint = FIRST_WAYPOINT;
    private marbles: EntityQuery<[typeof Marble, typeof LocalPosition, typeof Velocity]> | undefined;

    public constructor(private readonly route: readonly Waypoint[]) {
    }

    public reset(world: World): void {
        this.marbles?.dispose();
        this.marbles = new EntityQuery(world, [Marble, LocalPosition, Velocity]);
        this.waypoint = FIRST_WAYPOINT;
    }

    public steer(world: World, keys: ScriptedInput): void {
        if (this.marbles === undefined || world.resources.get(MarbleState).phase !== MarblePhase.Playing) {
            keys.hold(NO_KEYS);
            return;
        }
        let held: readonly Key[] = NO_KEYS;
        this.marbles.stream({read: {position: LocalPosition, velocity: Velocity}}).consume(({position, velocity}) => {
            const [x, z] = this.route[this.waypoint];
            if (Math.hypot(x - position.x, z - position.z) < REACHED_UNITS && this.waypoint < this.route.length - NEXT_WAYPOINT) this.waypoint++;
            const [targetX, targetZ] = this.route[this.waypoint];
            held = steeringKeys(steeringPush(targetX, position.x, velocity.xUnitsPerSecond), steeringPush(targetZ, position.z, velocity.zUnitsPerSecond));
        });
        keys.hold(held);
    }
}

const FIRST_ROLL_PILOT = new RoutePilot(FIRST_ROLL_ROUTE);

const MARBLE_SCRIPT: readonly ScriptPhase[] = [
    {segment: "title", ticks: MARBLE_TITLE_TICKS, yieldsToPendingWork: true},
    {segment: "attract", ticks: MARBLE_ATTRACT_TICKS},
    tapping("wake", Key.Down, MARBLE_WAKE_TICKS),
    {...tapping("start", Key.Enter, MARBLE_START_TICKS), yieldsToPendingWork: true},
    {segment: "roll", ticks: MARBLE_ROLL_TICKS, atStart: (_keys, world) => FIRST_ROLL_PILOT.reset(world), eachTick: (_tick, keys, world) => FIRST_ROLL_PILOT.steer(world, keys)},
    {segment: "pause", ticks: SINGLE_TICK, atStart: keys => keys.hold(NO_KEYS)},
    tapping("pause", Key.Escape, MARBLE_PAUSE_TICKS),
    tapping("pause", Key.Down),
    tapping("pause", Key.Up),
    tapping("pause", Key.Escape, MARBLE_RESUME_TICKS),
    {segment: "goal", ticks: MARBLE_GOAL_TICKS, eachTick: (_tick, keys, world) => FIRST_ROLL_PILOT.steer(world, keys)},
];

const UNDERWORKS_START_TICKS = 30;
const UNDERWORKS_WALK_TICKS = 90;

const UNDERWORKS_SCRIPT: readonly ScriptPhase[] = [
    {segment: "start", ticks: UNDERWORKS_START_TICKS},
    {segment: "walk", ticks: UNDERWORKS_WALK_TICKS, atStart: keys => keys.hold([Key.D, Key.S])},
    {segment: "walk", ticks: UNDERWORKS_WALK_TICKS, atStart: keys => keys.hold([Key.Left])},
    {segment: "walk", ticks: UNDERWORKS_WALK_TICKS, atStart: keys => keys.hold([Key.W])},
    {segment: "rest", ticks: UNDERWORKS_START_TICKS, atStart: keys => keys.hold([])},
];

export const DEMO_FRAME_HASH_SCRIPTS: Readonly<Record<HashedDemo, readonly ScriptPhase[]>> = {
    "swarm": SWARM_SCRIPT,
    "tanks": TANKS_SCRIPT,
    "2d": DEMO_2D_SCRIPT,
    "3d": DEMO_3D_SCRIPT,
    "widgets": WIDGETS_SCRIPT,
    "marble": MARBLE_SCRIPT,
    "underworks": UNDERWORKS_SCRIPT,
};
