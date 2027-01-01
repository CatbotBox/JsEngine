import {App} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {Key} from "../../../src/engine/input";
import {NetworkClient} from "../../../src/engine/network";
import {MemoryNetwork} from "../../../src/engine/testing/memoryNetwork";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {formatHudText} from "../../../src/engine/ui";
import {MemoryPixelPresenter} from "../../../src/backends/pixels";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {startPixelsDemo, TANKS_PROJECT} from "../../support/demoProjects";
import {expect, finishTest, log, recordConsole} from "../../support/integrationReport";
import {PlateWatch} from "../../support/tanks/plateWatch";
import {projectPlatform, TanksDriver} from "../../support/tanks/tanksDriver";
import {startTanksServer} from "../../support/tanks/tanksServer";
import {insertSaveData} from "../../support/tanks/tanksSaves";
import {TerminalScreen} from "../../support/terminalScreen";
import {TanksMenuAction} from "../../../demo/tanks/scripts/ui/menu/menuComponents";
import {ServerMode, TanksConfig, TanksPhase} from "../../../demo/tanks/generated/resources";

const SIZE = {widthPx: 640, heightPx: 384};
const UNUSED_TERMINAL_SIZE = {columns: 1, rows: 1};
const KEEP_LAST_FRAME = 1;
const FRAMES_PER_SECOND = 60;
const FRAME_MS = 1000 / FRAMES_PER_SECOND;
const TITLE_FRAMES = 5;
const INTRO_FRAMES = 20;
const SHOWN_FRAMES = 10;
const MAX_WAIT_FRAMES = 6 * FRAMES_PER_SECOND;
const MAX_COUNTDOWN_FRAMES = 12 * FRAMES_PER_SECOND;
const MANY_KILLS = 1234567890;
const LONGER_LAST_LIFE = "LAST LIFE, so take a good deal more care from here on";
const LAST_LIFE = 1;
const TITLE_PANELS = 1;
const TITLE_AND_PAUSE_PANELS = 2;
const TITLE_PAUSE_AND_RESULTS_PANELS = 3;
const NETWORK_SEED = 7;
const FIRST_STAGE = 0;
const FIRST_RANK = 1;
const RUSHER = 0;
const COUNTDOWN_SECONDS = [3, 2, 1];

recordConsole();

function startWorld(): {world: DebugWorld, presenter: MemoryPixelPresenter} {
    return {world: new App({platform: projectPlatform()}).createDebugWorld(), presenter: new MemoryPixelPresenter(SIZE)};
}

function dropOldFrames(presenter: MemoryPixelPresenter): void {
    presenter.frames.splice(0, presenter.frames.length - KEEP_LAST_FRAME);
}

function expectNoFaults(watch: PlateWatch, moment: string): void {
    expect(watch.faults.length === 0, `${moment}: every text and menu with a panel is covered on every frame, with no plain box and no panel left without its text${watch.faults.length > 0 ? ` (${watch.faults.length} faults: ${watch.faults.slice(0, SHOWN_FRAMES).join(", ")})` : ""}`);
}

function expectShown(watch: PlateWatch, name: string, ...parts: readonly string[]): void {
    const change = watch.changeOf(...parts);
    expect(change?.covered === true, `${name} appears with its panel around it on its first frame (${change === undefined ? "never shown" : `${change.widthUnits.toFixed(1)} units wide`})`);
}

function expectGrown(watch: PlateWatch, name: string, before: string, after: string): void {
    const short = watch.changeOf(before), long = watch.changeOf(after);
    expect(short !== undefined && long !== undefined && long.widthUnits > short.widthUnits && long.covered && long.onPlate,
        `${name}: its panel grows on the frame the text gets longer (${short?.widthUnits.toFixed(1)} -> ${long?.widthUnits.toFixed(1)} units)`);
}

async function checkSolo(): Promise<void> {
    log("--- solo: stage intro, call-outs, respawn, last life and stage clear");
    const {world, presenter} = startWorld(), watch = new PlateWatch(world);
    await insertSaveData(world);
    await startPixelsDemo(world, presenter, TANKS_PROJECT);
    const driver = new TanksDriver(world, new MemoryTerminal(UNUSED_TERMINAL_SIZE), new TerminalScreen(UNUSED_TERMINAL_SIZE.columns, UNUSED_TERMINAL_SIZE.rows), () => {
        dropOldFrames(presenter);
        watch.check();
    });
    const config = driver.config, stage = config.stages[FIRST_STAGE], kills = stage.killsToWin, rusher = config.bot.styles[RUSHER].callout;
    await driver.step(TITLE_FRAMES);
    expect(watch.panelsShown === TITLE_PANELS, "the title menu has its panel");
    driver.tap(Key.Enter);
    await driver.runUntil(() => driver.state.phase === TanksPhase.Playing && driver.ownTank() !== undefined, MAX_WAIT_FRAMES);
    await driver.step(INTRO_FRAMES);
    expectShown(watch, "the stage intro", String(kills));
    stage.killsToWin = MANY_KILLS;
    await driver.step(SHOWN_FRAMES);
    expectGrown(watch, "the stage intro", `${kills} `, String(MANY_KILLS));
    stage.killsToWin = kills;

    await driver.runUntil(() => watch.changeOf(rusher) !== undefined, MAX_WAIT_FRAMES);
    expectShown(watch, "a bot call-out", rusher);
    driver.tap(Key.Escape);
    await driver.step(SHOWN_FRAMES);
    expect(watch.panelsShown === TITLE_AND_PAUSE_PANELS, "the pause menu has its panel");
    driver.tap(Key.Escape);
    await driver.step(SHOWN_FRAMES);
    driver.destroyOwnTank();
    await driver.step(SHOWN_FRAMES);
    const respawn = formatHudText(config.hud.respawnFormat, {seconds: ""}).trim();
    expectShown(watch, "the respawn badge", respawn);

    const lastLife = config.hud.lastLifeText;
    driver.setBotKills(stage.botKillsToWin - LAST_LIFE);
    await driver.runUntil(() => watch.changeOf(lastLife) !== undefined, MAX_WAIT_FRAMES);
    expectShown(watch, "the last-life message", lastLife);
    config.hud.lastLifeText = LONGER_LAST_LIFE;
    await driver.step(SHOWN_FRAMES);
    expectGrown(watch, "the last-life message", lastLife, LONGER_LAST_LIFE);

    driver.setPlayerKills(kills);
    await driver.runUntil(() => driver.state.phase === TanksPhase.StageClear, MAX_WAIT_FRAMES);
    await driver.step(SHOWN_FRAMES);
    expectShown(watch, "STAGE CLEAR", "CLEAR");
    await driver.runUntil(() => driver.state.phase === TanksPhase.Playing, MAX_WAIT_FRAMES);
    driver.setBotKills(config.stages[driver.state.stage].botKillsToWin);
    await driver.runUntil(() => driver.menuShows(TanksMenuAction.Retry), MAX_WAIT_FRAMES);
    await driver.step(SHOWN_FRAMES);
    expect(watch.panelsShown === TITLE_PAUSE_AND_RESULTS_PANELS, "the results menu has its panel");
    expectShown(watch, "the new record badge", formatHudText(config.records.newRecordFormat, {rank: FIRST_RANK, difficulty: ""}).trim());
    expectNoFaults(watch, "solo");
    world.stop();
}

async function checkCountdown(): Promise<void> {
    log("--- versus: the round countdown");
    const network = new MemoryNetwork({seed: NETWORK_SEED}), server = await startTanksServer(network, ServerMode.Versus);
    const {world, presenter} = startWorld(), watch = new PlateWatch(world), client = world.resources.insert(new NetworkClient(network.clientTransport, network.now));
    await insertSaveData(world);
    await startPixelsDemo(world, presenter, TANKS_PROJECT);
    client.connect(server.url);
    const hud = world.resources.get(TanksConfig).freeForAll.hud, lineOf = (seconds: number): string => `\n${formatHudText(hud.countdownLines[hud.countdownLines.length - 1], {seconds})}`;
    for (let frame = 0; frame < MAX_COUNTDOWN_FRAMES && watch.changeOf("ROUND", lineOf(COUNTDOWN_SECONDS[COUNTDOWN_SECONDS.length - 1])) === undefined; frame++) {
        network.advance(FRAME_MS);
        server.world.step(FRAME_MS);
        world.step(FRAME_MS);
        await pendingWorkSettled();
        dropOldFrames(presenter);
        watch.check();
    }
    for (const seconds of COUNTDOWN_SECONDS) expectShown(watch, `the countdown at ${seconds}`, "ROUND", lineOf(seconds));
    expectNoFaults(watch, "versus");
    world.stop();
    server.world.stop();
}

async function main(): Promise<void> {
    await checkSolo();
    await checkCountdown();
    finishTest("tanks plates integration test");
}

void main();
