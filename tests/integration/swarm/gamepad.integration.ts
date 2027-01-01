import {App} from "../../../src/engine/core";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {GamepadAxis, GamepadButton, TOUCH_CONTROLS_PAD} from "../../../src/engine/input";
import {DEFAULT_STICK_DEADZONE_FRACTION} from "../../../src/engine/input/gamepadSettings";
import {expect, finishSwarmTest, log} from "../../support/swarm/report";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {startCellsDemo, SWARM_PROJECT} from "../../support/demoProjects";
import {SwarmConfig, SwarmPhase} from "../../../demo/swarm/generated/resources";
import {picksOf} from "../../../demo/swarm/scripts/augments/augmentPicks";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {HALF} from "../../../src/engine/math/units";
import {LAST_LIFE, NO_KEYS, ONE_PICK, RESTART_FRAMES, SAFE_LIVES, SECOND_TO_LAST_LIFE, SETTLE_FRAMES, STICK_AT_REST, STICK_MEASURED_FRAMES, TERMINAL_SIZE, UNIT_DECIMALS} from "../../support/swarm/testConstants";
import {projectPlatform, SwarmDriver} from "../../support/swarm/driver";
import {areOnly, describeCommands, rumbleOf, SwarmHostCommandLog} from "../../support/swarm/hostCommandLog";
import {phaseOf} from "../../support/swarm/entities";

const FULL_STICK = 1;
const HALF_DEFLECTED_STICK = DEFAULT_STICK_DEADZONE_FRACTION + HALF * (FULL_STICK - DEFAULT_STICK_DEADZONE_FRACTION);
const DRIFTING_STICK = DEFAULT_STICK_DEADZONE_FRACTION * HALF;
const SLIGHT_TOUCH = 0.1;
const STICK_AIM_RAD = -Math.PI / 3;
const STICK_FIRE_FRAMES = 30;
const HALF_SPEED_TOLERANCE = 0.01;
const AIM_TOLERANCE_RAD = 0.01;
const SLIGHT_AIM_TOLERANCE_RAD = 0.05;

async function runWithPad(): Promise<void> {
    log("--- Swarm with a gamepad");
    const terminal = new MemoryTerminal(TERMINAL_SIZE);
    const world = new App({platform: projectPlatform()}).createDebugWorld();
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    const hostCommands = new SwarmHostCommandLog();
    hostCommands.install(world);
    const driver = new SwarmDriver(world, () => {
        terminal.clear();
        hostCommands.drain();
    });
    const state = driver.state;
    const config = world.resources.get(SwarmConfig);
    const startLives = config.ship.startLives, startBombs = config.bomb.startBombs;
    const bombRumble = rumbleOf(config.bombRumble), shipHitRumble = rumbleOf(config.shipHitRumble);

    driver.step(SETTLE_FRAMES);
    driver.connectPad();
    driver.tapPad(GamepadButton.Start);
    driver.step();
    await pendingWorkSettled();
    driver.step();
    expect(state.phase === SwarmPhase.Playing, `Start on the title screen starts a game (${state.phase})`);
    state.lives = SAFE_LIVES;

    const halfTravel = driver.stickTravelX(HALF_DEFLECTED_STICK, STICK_MEASURED_FRAMES);
    const fullTravel = driver.stickTravelX(-FULL_STICK, STICK_MEASURED_FRAMES);
    expect(fullTravel > 0 && Math.abs(halfTravel / fullTravel - HALF) < HALF_SPEED_TOLERANCE,
        `a half-deflected left stick moves the ship half as far as a full one (${halfTravel.toFixed(UNIT_DECIMALS)} vs ${fullTravel.toFixed(UNIT_DECIMALS)} units)`);

    driver.tiltStick(GamepadAxis.RightX, DRIFTING_STICK);
    driver.step(STICK_FIRE_FRAMES);
    expect(driver.bulletCount() === 0, `a drifting right stick fires nothing (${driver.bulletCount()} bullets)`);

    driver.tiltStick(GamepadAxis.RightX, Math.cos(STICK_AIM_RAD));
    driver.tiltStick(GamepadAxis.RightY, Math.sin(STICK_AIM_RAD));
    driver.step(STICK_FIRE_FRAMES);
    const headings = driver.bulletHeadings();
    expect(headings.length > 0 && headings.every(heading => Math.abs(heading - STICK_AIM_RAD) < AIM_TOLERANCE_RAD),
        `a tilted right stick fires bullets along the stick (${headings.length} bullets)`);
    driver.tiltStick(GamepadAxis.RightX, STICK_AT_REST);
    driver.tiltStick(GamepadAxis.RightY, STICK_AT_REST);

    const cleared = driver.runUntil(() => driver.bulletCount() === 0, () => driver.hold(NO_KEYS));
    driver.connectPad(TOUCH_CONTROLS_PAD);
    driver.tiltStick(GamepadAxis.RightX, SLIGHT_TOUCH * Math.cos(STICK_AIM_RAD), TOUCH_CONTROLS_PAD);
    driver.tiltStick(GamepadAxis.RightY, SLIGHT_TOUCH * Math.sin(STICK_AIM_RAD), TOUCH_CONTROLS_PAD);
    driver.step(STICK_FIRE_FRAMES);
    const touchHeadings = driver.bulletHeadings();
    expect(cleared && touchHeadings.length > 0 && touchHeadings.every(heading => Math.abs(heading - STICK_AIM_RAD) < SLIGHT_AIM_TOLERANCE_RAD),
        `a slight push of the on-screen stick fires bullets along it (${touchHeadings.length} bullets)`);
    driver.tiltStick(GamepadAxis.RightX, STICK_AT_REST, TOUCH_CONTROLS_PAD);
    driver.tiltStick(GamepadAxis.RightY, STICK_AT_REST, TOUCH_CONTROLS_PAD);

    const bombsBefore = state.bombs;
    const commandsBeforeBomb = hostCommands.gamepadCommandCount();
    driver.tapPad(GamepadButton.South);
    driver.step();
    expect(state.bombs === bombsBefore - 1, `South drops a bomb (${bombsBefore} -> ${state.bombs})`);
    const bombCommands = hostCommands.gamepadCommandsSince(commandsBeforeBomb);
    expect(areOnly(bombCommands, bombRumble), `the bomb records one rumble with the bomb values (${describeCommands(bombCommands)})`);

    state.lives = SECOND_TO_LAST_LIFE;
    const commandsBeforeHit = hostCommands.gamepadCommandCount();
    const hit = driver.runUntil(() => state.lives === LAST_LIFE, () => driver.hold(NO_KEYS));
    const hitCommands = hostCommands.gamepadCommandsSince(commandsBeforeHit);
    expect(hit && areOnly(hitCommands, shipHitRumble), `losing a life records one rumble with the hit values (${describeCommands(hitCommands)})`);

    const commandsBeforeLastHit = hostCommands.gamepadCommandCount();
    const over = driver.runUntil(() => state.phase === SwarmPhase.GameOver, () => driver.hold(NO_KEYS));
    expect(over, "losing the last life ends the padded game");
    const lastHitCommands = hostCommands.gamepadCommandsSince(commandsBeforeLastHit);
    expect(areOnly(lastHitCommands, shipHitRumble), `losing the last life records one rumble with the hit values (${describeCommands(lastHitCommands)})`);
    driver.tapPad(GamepadButton.Start);
    driver.step(RESTART_FRAMES);
    expect(state.phase === SwarmPhase.Playing, `Start after game over restarts (${state.phase})`);
    expect(state.score === 0 && state.wave === 1 && state.lives === startLives && state.bombs === startBombs,
        "the pad-restarted game has fresh state");

    const offeredAugment = config.augments.list.length - 1;
    state.phase = SwarmPhase.Choosing;
    state.augmentChoices = [offeredAugment];
    driver.tapPad(GamepadButton.West);
    driver.step();
    expect(phaseOf(state) === SwarmPhase.Playing && picksOf(state.augmentPicks, offeredAugment) === ONE_PICK,
        `West on the pad picks the first offered augment (${config.augments.list[offeredAugment].name})`);
}

async function main(): Promise<void> {
    await runWithPad();
    finishSwarmTest("swarm gamepad");
}

void main();
