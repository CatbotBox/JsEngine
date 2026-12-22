import {App, EntityQuery} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {MemoryPlatform, MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {GamepadButton} from "../../../src/engine/input";
import {expect, finishSwarmTest, log} from "../../support/swarm/report";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {TerminalScreen} from "../../support/terminalScreen";
import {startCellsDemo, SWARM_PROJECT} from "../../support/demoProjects";
import {SwarmHud} from "../../../demo/swarm/scripts/ui/hud/hudComponents";
import {SwarmConfig, SwarmPhase} from "../../../demo/swarm/generated/config";
import {quitConfirmArmed} from "../../../demo/swarm/scripts/flow/quitConfirm";
import {titleMenuOf, TitlePanel} from "../../../demo/swarm/scripts/ui/title/titleMenu";
import type {HintText} from "../../../demo/swarm/generated/config";
import {formatHudLines} from "../../../src/engine/ui";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {projectPlatform, SwarmDriver} from "../../support/swarm/driver";
import {EXTRA_FRAME, FRAME_MS, LAST_LIFE, LINE_BREAK, NO_KEYS, SAFE_LIVES, SETTLE_FRAMES, TERMINAL_SIZE} from "../../support/swarm/testConstants";
import {SwarmHostCommandLog} from "../../support/swarm/hostCommandLog";
import {DESKTOP_WINDOW, reportHostWindow} from "../../support/swarm/hostWindow";
import {settingsMenuOpen} from "../../support/swarm/pauseChecks";

function hudRootEnabled(world: DebugWorld): boolean {
    const query = new EntityQuery(world, [SwarmHud]);
    const hud = query.tryGetSingleton({hud: SwarmHud})?.hud.hud;
    query.dispose();
    return hud !== undefined && world.entityManager.isEnabled(hud);
}

async function startPadWorld(): Promise<{world: DebugWorld, driver: SwarmDriver, platform: MemoryPlatform, screen: TerminalScreen}> {
    const terminal = new MemoryTerminal(TERMINAL_SIZE);
    const screen = new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows);
    const platform = projectPlatform();
    const world = new App({platform}).createDebugWorld();
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    const hostCommands = new SwarmHostCommandLog();
    hostCommands.install(world);
    reportHostWindow(world, DESKTOP_WINDOW);
    const driver = new SwarmDriver(world, () => {
        screen.write(terminal.text());
        terminal.clear();
        hostCommands.drain();
    });
    driver.step(SETTLE_FRAMES);
    driver.connectPad();
    return {world, driver, platform, screen};
}

async function runPadBindings(): Promise<void> {
    log("--- Swarm pad bindings");
    const {world, driver, platform, screen} = await startPadWorld();
    const state = driver.state, config = world.resources.get(SwarmConfig), hints = config.hud.hints, quitConfirm = config.hud.quitConfirm;
    const emptyPadHints = Object.entries(hints).filter(([, hint]) => (hint as HintText).pad === "").map(([action]) => action);
    expect(emptyPadHints.length === 0, `every control hint has pad text (${emptyPadHints.join(", ") || "none empty"})`);
    driver.tapPad(GamepadButton.Select);
    driver.step(SETTLE_FRAMES);
    expect(titleMenuOf(world).panel === TitlePanel.SoloScores && hudRootEnabled(world) && screen.text().includes(hints.nextHighScores.pad.trim()),
        `Select on the title shows the next high-score table, names itself ("${hints.nextHighScores.pad.trim()}") and keeps the HUD`);
    driver.tapPad(GamepadButton.Select);
    driver.step();
    driver.tapPad(GamepadButton.Select);
    driver.step(SETTLE_FRAMES);
    expect(titleMenuOf(world).panel === TitlePanel.None && screen.text().includes(hints.titleMenu.pad),
        `two more Selects hide the tables and bring back the ship and difficulty with the pad's menu hint ("${hints.titleMenu.pad}")`);
    driver.tapPad(GamepadButton.North);
    driver.step(SETTLE_FRAMES);
    expect(settingsMenuOpen(world), "North on the title opens the settings");
    driver.tapPad(GamepadButton.East);
    driver.step(SETTLE_FRAMES);
    expect(!settingsMenuOpen(world) && !quitConfirmArmed(world) && platform.quitCount === 0, "East closes the settings without arming the quit");
    driver.tapPad(GamepadButton.North);
    driver.step(SETTLE_FRAMES);
    driver.tapPad(GamepadButton.North);
    driver.step(SETTLE_FRAMES);
    expect(!settingsMenuOpen(world), "North closes the settings it opened");
    const titleQuitPrompt = formatHudLines(quitConfirm.titlePromptLines, {back: hints.back.pad}).join(LINE_BREAK).trim();
    driver.tapPad(GamepadButton.East);
    driver.step(SETTLE_FRAMES);
    expect(quitConfirmArmed(world) && screen.text().includes(titleQuitPrompt) && platform.quitCount === 0, `East on the title asks to confirm ("${titleQuitPrompt}") instead of quitting`);
    driver.step(Math.ceil(quitConfirm.windowMs / FRAME_MS) + EXTRA_FRAME);
    expect(!quitConfirmArmed(world) && screen.text().includes(`${hints.start.pad} to start`) && platform.quitCount === 0,
        `the quit prompt lapses after ${quitConfirm.windowMs} ms and the start prompt returns`);

    driver.tapPad(GamepadButton.Start);
    driver.step();
    await pendingWorkSettled();
    driver.runUntil(() => state.phase === SwarmPhase.Playing, () => driver.hold(NO_KEYS));
    state.lives = SAFE_LIVES;
    driver.tapPad(GamepadButton.Select);
    driver.step(SETTLE_FRAMES);
    const hiddenBySelect = !hudRootEnabled(world);
    driver.tapPad(GamepadButton.Select);
    driver.step(SETTLE_FRAMES);
    expect(hiddenBySelect && hudRootEnabled(world), "Select in game hides the HUD and shows it again");
    driver.tapPad(GamepadButton.East);
    driver.step();
    expect(!quitConfirmArmed(world) && platform.quitCount === 0, "East during play never arms the quit");
    state.lives = LAST_LIFE;
    driver.runUntil(() => state.phase === SwarmPhase.GameOver, () => driver.hold(NO_KEYS));
    driver.step(SETTLE_FRAMES);
    expect(screen.text().includes(hints.quit.pad.trim()), `the game over prompt names the pad's quit ("${hints.quit.pad.trim()}")`);
    const gameOverQuitPrompt = formatHudLines(quitConfirm.gameOverPromptLines, {back: hints.back.pad}).join(LINE_BREAK).trim();
    driver.tapPad(GamepadButton.East);
    driver.step(SETTLE_FRAMES);
    expect(quitConfirmArmed(world) && screen.text().includes(gameOverQuitPrompt) && platform.quitCount === 0, `East at game over asks to confirm ("${gameOverQuitPrompt}")`);
    driver.tapPad(GamepadButton.East);
    driver.step();
    expect(platform.quitCount === 1, "a second East at game over quits");
    world.stop();

    const title = await startPadWorld();
    title.driver.tapPad(GamepadButton.East);
    title.driver.step();
    title.driver.tapPad(GamepadButton.East);
    title.driver.step();
    expect(title.platform.quitCount === 1, "two East presses on the title quit");
    title.world.stop();
}

async function main(): Promise<void> {
    await runPadBindings();
    finishSwarmTest("swarm pad bindings");
}

void main();
