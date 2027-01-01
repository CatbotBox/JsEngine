import {App} from "../../../src/engine/core";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {GamepadAxis, GamepadButton, Key, PointerKind} from "../../../src/engine/input";
import {expect, finishSwarmTest, log} from "../../support/swarm/report";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {TerminalScreen} from "../../support/terminalScreen";
import {startCellsDemo, SWARM_PROJECT} from "../../support/demoProjects";
import {SwarmConfig, SwarmPhase} from "../../../demo/swarm/generated/resources";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {NO_KEYS, SAFE_LIVES, SETTLE_FRAMES, STICK_AT_REST, TERMINAL_SIZE} from "../../support/swarm/testConstants";
import {projectPlatform, SwarmDriver} from "../../support/swarm/driver";
import {pressPointer, releasePointer} from "../../support/uiPointer";

const HINT_STICK_DRIFT = 0.1;
const SCREEN_CORNER = {x: 0, y: 0};
const HINT_AUGMENT_CHOICES: readonly number[] = [0, 1, 2];

async function runHintDevices(): Promise<void> {
    log("--- Swarm hints follow the last device");
    const terminal = new MemoryTerminal(TERMINAL_SIZE);
    const screen = new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows);
    const world = new App({platform: projectPlatform()}).createDebugWorld();
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    const driver = new SwarmDriver(world, () => {
        screen.write(terminal.text());
        terminal.clear();
    });
    const state = driver.state, hints = world.resources.get(SwarmConfig).hud.hints;
    const keyPrompt = `${hints.start.keys} to start`, padPrompt = `${hints.start.pad} to start`;
    const showsKeyTitle = () => screen.text().includes(keyPrompt) && screen.text().includes(hints.titleMenu.keys) && !screen.text().includes(padPrompt);
    const showsPadTitle = () => screen.text().includes(padPrompt) && screen.text().includes(hints.titleMenu.pad) && !screen.text().includes(keyPrompt);

    driver.step(SETTLE_FRAMES);
    expect(showsKeyTitle(), `the title starts with key hints ("${keyPrompt}", ${hints.titleMenu.keys})`);
    driver.connectPad();
    driver.step(SETTLE_FRAMES);
    expect(showsKeyTitle(), "connecting a pad without pressing anything keeps the key hints");
    driver.tiltStick(GamepadAxis.LeftX, HINT_STICK_DRIFT);
    driver.step(SETTLE_FRAMES);
    driver.tiltStick(GamepadAxis.LeftX, STICK_AT_REST);
    driver.step(SETTLE_FRAMES);
    expect(showsKeyTitle(), `left stick drift of ${HINT_STICK_DRIFT} under the deadzone keeps the key hints`);
    driver.tapPad(GamepadButton.RightStick);
    driver.step(SETTLE_FRAMES);
    expect(showsPadTitle() && !screen.text().includes(hints.titleMenu.keys),
        `a pad button press switches the title to pad hints ("${padPrompt}", ${hints.titleMenu.pad} instead of ${hints.titleMenu.keys})`);
    driver.tap(Key.Z);
    driver.step(SETTLE_FRAMES);
    expect(showsKeyTitle(), "a key press switches the title back to key hints");

    driver.tapPad(GamepadButton.Start);
    driver.step();
    await pendingWorkSettled();
    driver.runUntil(() => state.phase === SwarmPhase.Playing, () => driver.hold(NO_KEYS));
    state.lives = SAFE_LIVES;
    state.phase = SwarmPhase.Choosing;
    state.augmentChoices = [...HINT_AUGMENT_CHOICES];
    driver.step(SETTLE_FRAMES);
    const padPick = `${hints.pickAugment.pad} ${hints.firstAugment.pad}, ${hints.secondAugment.pad} or ${hints.thirdAugment.pad}`;
    const keyPick = `${hints.pickAugment.keys} ${hints.firstAugment.keys}, ${hints.secondAugment.keys} or ${hints.thirdAugment.keys}`;
    expect(screen.text().includes(padPick) && screen.text().includes(`[${hints.firstAugment.pad}]`) && screen.text().includes(`[${hints.skip.pad}]`),
        `after the pad's Start the augment banner names pad buttons ("${padPick}", [${hints.firstAugment.pad}], [${hints.skip.pad}])`);
    driver.tap(Key.Z);
    driver.step(SETTLE_FRAMES);
    expect(screen.text().includes(keyPick) && screen.text().includes(`[${hints.firstAugment.keys}]`) && screen.text().includes(`[${hints.skip.keys}]`),
        `a key press switches the augment banner back to keys and the mouse ("${keyPick}")`);
    const touchPick = `${hints.pickAugment.touch} ${hints.firstAugment.touch}, ${hints.secondAugment.touch} or ${hints.thirdAugment.touch}`;
    pressPointer(world, SCREEN_CORNER, PointerKind.Touch);
    releasePointer(world, SCREEN_CORNER, PointerKind.Touch);
    driver.step(SETTLE_FRAMES);
    expect(screen.text().includes(touchPick), `a finger on the screen switches it to tapping ("${touchPick}")`);
    world.stop();
}

async function main(): Promise<void> {
    await runHintDevices();
    finishSwarmTest("swarm hints");
}

void main();
