import {App} from "../../../src/engine/core";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {expect, finishSwarmTest, log} from "../../support/swarm/report";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {TerminalScreen} from "../../support/terminalScreen";
import {startCellsDemo, SWARM_PROJECT} from "../../support/demoProjects";
import {SwarmPauseAction} from "../../../demo/swarm/scripts/ui/pause/pauseComponents";
import {SwarmConfig} from "../../../demo/swarm/generated/config";
import {unlockEverySwarmOption} from "../../support/swarm/progress";
import {fullLogoRow} from "../../support/swarm/screens";
import {NO_PLAYS, ONE_PLAY, SETTLE_FRAMES, TERMINAL_SIZE} from "../../support/swarm/testConstants";
import {projectPlatform, SwarmDriver} from "../../support/swarm/driver";
import {SwarmHostCommandLog} from "../../support/swarm/hostCommandLog";
import {DESKTOP_WINDOW, reportHostWindow} from "../../support/swarm/hostWindow";
import {checkTitleSelection, quitToTitle, startRunFromTitle} from "../../support/swarm/titleChecks";
import {checkPadPause, checkPauseFreezes, checkRestartFromPause, checkResume, checkSettingsFromPause, choosePauseAction, openPauseMenu} from "../../support/swarm/pauseChecks";
import {checkHard, checkRerollAndSkip, checkShipLoadouts} from "../../support/swarm/runOptionChecks";

const FIRST_LOGO_ROW = 0;

async function runPauseAndRunOptions(): Promise<void> {
    log("--- Swarm pause menu and run options");
    const terminal = new MemoryTerminal(TERMINAL_SIZE);
    const screen = new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows);
    const platform = projectPlatform();
    const world = new App({platform}).createDebugWorld();
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    unlockEverySwarmOption(world);
    const hostCommands = new SwarmHostCommandLog();
    hostCommands.install(world);
    reportHostWindow(world, DESKTOP_WINDOW);
    const driver = new SwarmDriver(world, () => {
        screen.write(terminal.text());
        terminal.clear();
        hostCommands.drain();
    });
    const config = world.resources.get(SwarmConfig);
    const screenText = () => screen.text();
    driver.step(SETTLE_FRAMES);
    checkTitleSelection(world, driver, config, screenText);
    const navigations = hostCommands.playsOf("uiNavigate.wav").length, confirmsBeforeStart = hostCommands.playsOf("uiConfirm.wav").length;
    expect(navigations > NO_PLAYS, `changing the ship or difficulty on the title plays the navigate cue (${navigations})`);
    await startRunFromTitle(driver);
    expect(hostCommands.playsOf("uiConfirm.wav").length === confirmsBeforeStart + ONE_PLAY, "starting a run plays the confirm cue once");
    const confirmsBeforePause = hostCommands.playsOf("uiConfirm.wav").length;
    const frozen = checkPauseFreezes(world, driver, platform, screenText);
    expect(hostCommands.playsOf("uiConfirm.wav").length === confirmsBeforePause + ONE_PLAY, "opening the pause menu plays the confirm cue");
    checkSettingsFromPause(world, driver, frozen);
    checkResume(world, driver);
    checkPadPause(world, driver);
    checkRestartFromPause(world, driver, config);
    checkRerollAndSkip(world, driver, config, screenText, hostCommands);
    expect(await quitToTitle(world, driver) && driver.enemyCount() === 0 && !driver.state.paused && platform.quitCount === 0 && screenText().includes(fullLogoRow(config.hud.logo, FIRST_LOGO_ROW)),
        "QUIT TO TITLE clears the field and returns to the title screen without quitting");
    await checkShipLoadouts(world, driver, config, screenText);
    await checkHard(world, driver, config, screenText);
    openPauseMenu(driver);
    choosePauseAction(world, driver, SwarmPauseAction.QuitGame);
    driver.step();
    expect(platform.quitCount === 1, "QUIT GAME in the pause menu quits");
}

async function main(): Promise<void> {
    await runPauseAndRunOptions();
    finishSwarmTest("swarm pause and run options");
}

void main();
