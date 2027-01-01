import {App, EntityQuery} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {GamepadAxis, Key, NO_MODIFIERS, PointerButton} from "../../../src/engine/input";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import type {Color} from "../../../src/engine/rendering";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../../src/engine/rendering";
import {Sprite} from "../../../src/engine/rendering/2d";
import {LocalPosition} from "../../../src/engine/translation";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {startCellsDemo, SWARM_PROJECT} from "../../support/demoProjects";
import {expect, finishSwarmTest, log} from "../../support/swarm/report";
import {projectPlatform, SwarmDriver} from "../../support/swarm/driver";
import {SwarmHostCommandLog} from "../../support/swarm/hostCommandLog";
import {quitToTitle, startRunFromTitle} from "../../support/swarm/titleChecks";
import {EXTRA_FRAME, FRAME_MS, HELD_INTERMISSION_MS, LAST_LIFE, NO_KEYS, OCTANTS, RESTART_FRAMES, SAFE_LIVES, SETTLE_FRAMES, STICK_AT_REST, TERMINAL_SIZE, UNIT_DECIMALS} from "../../support/swarm/testConstants";
import {SwarmConfig, SwarmPhase} from "../../../demo/swarm/generated/resources";
import {AimMarker} from "../../../demo/swarm/scripts/player/shipComponents";
import {SwarmAttractShip} from "../../../demo/swarm/scripts/ui/title/titleComponents";
import {SwarmArena} from "../../../demo/swarm/scripts/arena/arena";

const OCTANT_RAD = Math.PI / 4;
const AIM_FRAMES = 4;
const PLACEMENT_TOLERANCE_UNITS = 0.01;
const SHOWN_OPACITY = 1;
const HIDDEN_OPACITY = 0;
const ONE_MARKER = 1;
const HALF = 0.5;
const STICK_AIM_RAD = -Math.PI / 3;
const POINTER_OFFSET_COLUMNS = -12;
const POINTER_OFFSET_ROWS = 4;
const BLINK_CYCLES = 3;
const BLINK_PHASES = 2;
const FIRE_KEYS_BY_OCTANT: readonly (readonly Key[])[] = [
    [Key.Right], [Key.Right, Key.Down], [Key.Down], [Key.Left, Key.Down],
    [Key.Left], [Key.Left, Key.Up], [Key.Up], [Key.Right, Key.Up],
];

interface ShownMarker {
    readonly x: number;
    readonly y: number;
    readonly opacity: number;
    readonly tint: Color;
}

function markersIn(world: DebugWorld): ShownMarker[] {
    const markers: ShownMarker[] = [];
    const query = new EntityQuery(world, [AimMarker, Sprite, LocalPosition]);
    query.stream({read: {sprite: Sprite, position: LocalPosition}}).forEach(({sprite, position}) => {
        markers.push({x: position.x, y: position.y, opacity: sprite.opacity, tint: sprite.tint});
    });
    query.dispose();
    return markers;
}

function attractShipsIn(world: DebugWorld): number {
    const query = new EntityQuery(world, [SwarmAttractShip]);
    const count = query.enabledEntityCount();
    query.dispose();
    return count;
}

function describeMarkers(markers: readonly ShownMarker[]): string {
    return markers.map(marker => `${marker.x.toFixed(UNIT_DECIMALS)},${marker.y.toFixed(UNIT_DECIMALS)} at ${marker.opacity.toFixed(UNIT_DECIMALS)}`).join("; ") || "none";
}

class MarkerCheck {
    public constructor(private readonly world: DebugWorld, private readonly driver: SwarmDriver, private readonly config: SwarmConfig) {
    }

    public only(): ShownMarker | undefined {
        const markers = markersIn(this.world);
        return markers.length === ONE_MARKER ? markers[0] : undefined;
    }

    public pointsAlong(directionRad: number): boolean {
        const marker = this.only(), ship = this.driver.shipPosition(), distance = this.config.ship.aimMarker.distanceUnits;
        return marker !== undefined
            && Math.abs(marker.x - (ship.x + Math.cos(directionRad) * distance)) < PLACEMENT_TOLERANCE_UNITS
            && Math.abs(marker.y - (ship.y + Math.sin(directionRad) * distance)) < PLACEMENT_TOLERANCE_UNITS;
    }

    public shownInShipTint(): boolean {
        const marker = this.only();
        return marker !== undefined && marker.opacity === SHOWN_OPACITY && marker.tint === this.config.shipModels[this.driver.ship().model].aimMarkerTint;
    }

    public opacity(): number | undefined {
        return this.only()?.opacity;
    }

    public describe(): string {
        const ship = this.driver.shipPosition();
        return `ship ${ship.x.toFixed(UNIT_DECIMALS)},${ship.y.toFixed(UNIT_DECIMALS)}, markers ${describeMarkers(markersIn(this.world))}`;
    }
}

function checkKeyboardAim(driver: SwarmDriver, markers: MarkerCheck): void {
    const misplaced: string[] = [];
    for (let octant = 0; octant < OCTANTS; octant++) {
        driver.hold(FIRE_KEYS_BY_OCTANT[octant]);
        driver.step(AIM_FRAMES);
        if (!markers.pointsAlong(octant * OCTANT_RAD) || !markers.shownInShipTint()) misplaced.push(`${FIRE_KEYS_BY_OCTANT[octant].join("+")}: ${markers.describe()}`);
    }
    expect(misplaced.length === 0, `each of the eight arrow-key aims shows the marker at full opacity in the ship model's tint, a fixed distance from the ship along the aim (${misplaced.join(" | ") || "all placed"})`);
}

function checkFade(driver: SwarmDriver, markers: MarkerCheck, config: SwarmConfig): void {
    const aimMarker = config.ship.aimMarker, lastAimRad = (OCTANTS - 1) * OCTANT_RAD;
    driver.hold(NO_KEYS);
    const heldFrames = Math.floor(aimMarker.holdMs / FRAME_MS) - EXTRA_FRAME;
    driver.step(heldFrames);
    const held = markers.opacity();
    driver.step(Math.ceil((aimMarker.holdMs + aimMarker.fadeMs * HALF) / FRAME_MS) - heldFrames);
    const fading = markers.opacity(), stillAimed = markers.pointsAlong(lastAimRad);
    driver.step(Math.ceil(aimMarker.fadeMs * HALF / FRAME_MS) + EXTRA_FRAME);
    const faded = markers.opacity();
    expect(held === SHOWN_OPACITY && fading !== undefined && fading > HIDDEN_OPACITY && fading < SHOWN_OPACITY && stillAimed && faded === HIDDEN_OPACITY,
        `letting go of the aim keeps the marker for ${aimMarker.holdMs} ms, then fades it out over ${aimMarker.fadeMs} ms where it last pointed (${held}, ${fading}, ${faded})`);
}

function checkStickAim(driver: SwarmDriver, markers: MarkerCheck): void {
    driver.connectPad();
    driver.tiltStick(GamepadAxis.RightX, Math.cos(STICK_AIM_RAD));
    driver.tiltStick(GamepadAxis.RightY, Math.sin(STICK_AIM_RAD));
    driver.step(AIM_FRAMES);
    expect(markers.pointsAlong(STICK_AIM_RAD) && markers.shownInShipTint(), `the right stick points the marker along the stick (${markers.describe()})`);
    driver.tiltStick(GamepadAxis.RightX, STICK_AT_REST);
    driver.tiltStick(GamepadAxis.RightY, STICK_AT_REST);
    driver.step();
}

function checkPointerAim(world: DebugWorld, driver: SwarmDriver, markers: MarkerCheck): void {
    const view = world.resources.get(SwarmArena).view, ship = driver.shipPosition();
    const x = Math.round(ship.x - view.xMin) + POINTER_OFFSET_COLUMNS;
    const y = Math.round((ship.y - view.yMin) / SCREEN_UNIT_HEIGHT_PER_WIDTH) + POINTER_OFFSET_ROWS;
    const aimRad = Math.atan2(view.yMin + y * SCREEN_UNIT_HEIGHT_PER_WIDTH - ship.y, view.xMin + x - ship.x);
    driver.input.enqueue({type: "pointerMove", x, y, ...NO_MODIFIERS});
    driver.input.enqueue({type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
    driver.step(AIM_FRAMES);
    expect(markers.pointsAlong(aimRad) && markers.shownInShipTint(), `holding the mouse button points the marker toward the pointer (${markers.describe()})`);
    driver.input.enqueue({type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
    driver.step();
}

function checkBlink(driver: SwarmDriver, markers: MarkerCheck, config: SwarmConfig): void {
    driver.hold([Key.Right]);
    driver.step(AIM_FRAMES);
    driver.ship().invulnerableRemainingMs = config.ship.invulnerabilityMs;
    const seen = new Set<number>();
    let mismatches = 0;
    const frames = Math.ceil(config.ship.blinkIntervalMs * BLINK_PHASES * BLINK_CYCLES / FRAME_MS);
    for (let frame = 0; frame < frames; frame++) {
        driver.step();
        const opacity = markers.opacity();
        if (opacity === undefined || opacity !== driver.shipOpacity()) mismatches++;
        else seen.add(opacity);
    }
    expect(mismatches === 0 && seen.has(SHOWN_OPACITY) && seen.has(HIDDEN_OPACITY),
        `while the ship blinks invulnerable the marker blinks with it (${mismatches} frames out of step over ${frames})`);
    driver.ship().invulnerableRemainingMs = 0;
}

async function checkGameOverAndTitle(world: DebugWorld, driver: SwarmDriver, markers: MarkerCheck): Promise<void> {
    const state = driver.state;
    state.lives = LAST_LIFE;
    state.intermissionRemainingMs = FRAME_MS;
    const over = driver.runUntil(() => state.phase === SwarmPhase.GameOver, () => driver.ramNearest());
    driver.hold([Key.Right]);
    driver.step(AIM_FRAMES);
    expect(over && markers.opacity() === HIDDEN_OPACITY, `the marker hides once the ship is lost, aim held or not (${state.phase}, ${markers.describe()})`);
    driver.hold(NO_KEYS);
    driver.tap(Key.R);
    driver.step(RESTART_FRAMES);
    expect(state.phase === SwarmPhase.Playing && markers.opacity() === HIDDEN_OPACITY, `a restarted run keeps the marker hidden until the player aims (${markers.describe()})`);
    const onTitle = await quitToTitle(world, driver);
    expect(onTitle && markersIn(world).length === 0 && attractShipsIn(world) > 0, `quitting to the title removes the marker and the attract swarm gets none (${describeMarkers(markersIn(world))})`);
}

async function runAimMarker(): Promise<void> {
    log("--- Swarm aim marker");
    const terminal = new MemoryTerminal(TERMINAL_SIZE);
    const world = new App({platform: projectPlatform()}).createDebugWorld();
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    const hostCommands = new SwarmHostCommandLog();
    hostCommands.install(world);
    const driver = new SwarmDriver(world, () => {
        terminal.clear();
        hostCommands.drain();
    });
    const config = world.resources.get(SwarmConfig), state = driver.state;
    const markers = new MarkerCheck(world, driver, config);

    driver.step(SETTLE_FRAMES);
    expect(attractShipsIn(world) > 0 && markersIn(world).length === 0, `the title's attract swarm flies without aim markers (${attractShipsIn(world)} attract ships)`);
    await startRunFromTitle(driver);
    expect(state.phase === SwarmPhase.Playing, `Enter starts a run (${state.phase})`);
    state.lives = SAFE_LIVES;
    state.intermissionRemainingMs = HELD_INTERMISSION_MS;
    driver.ship().invulnerableRemainingMs = 0;
    driver.step(SETTLE_FRAMES);
    expect(markers.opacity() === HIDDEN_OPACITY, `the ship gets one aim marker, hidden until the player aims (${markers.describe()})`);

    checkKeyboardAim(driver, markers);
    checkFade(driver, markers, config);
    checkStickAim(driver, markers);
    checkPointerAim(world, driver, markers);
    checkBlink(driver, markers, config);
    await checkGameOverAndTitle(world, driver, markers);
}

async function main(): Promise<void> {
    await runAimMarker();
    finishSwarmTest("swarm aim marker");
}

void main();
