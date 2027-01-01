import {App} from "../../../src/engine/core";
import {Key} from "../../../src/engine/input";
import {Vec} from "../../../src/engine/math";
import {inflate} from "../../../src/engine/rendering/3d";
import {MemoryPlatform, MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter, nodePlatform} from "../../../src/hosts/terminal";
import {MarblePhase} from "../../../demo/marble/generated/resources";
import {MARBLE_PROJECT, startCellsDemo} from "../../support/demoProjects";
import {MarbleHostCommandLog} from "../../support/marble/hostCommandLog";
import {MarbleDriver} from "../../support/marble/driver";
import {
    LANES_ALONG_THE_LEDGE,
    LANES_INTO_HOLE,
    LANES_INTO_THE_LEFT_RAIL,
    LANES_TO_CHECKPOINT,
    LANES_TO_GAP,
    playFirstRoll,
    rideLanesPlatform,
} from "../../support/marble/levelRoutes";
import {MarbleScreen} from "../../support/marble/screen";
import {expect, finishMarbleTest} from "../../support/marble/report";

const TERMINAL_SIZE = {columns: 120, rows: 40};
const SETTLE_FRAMES = 30;
const FIRST_LEVEL_INDEX = 0;
const LANES_LEVEL_INDEX = 1;
const NEXT_LEVEL_LABEL = "Next level";
const NO_FALLS = 0;
const ONE_FALL = 1;
const ONE_PLAY = 1;
const ONE_LIT_PAD = 1;
const NOTHING = 0;

async function main(): Promise<void> {
    const platform = new MemoryPlatform({fileSource: nodePlatform().files, inflate});
    const world = new App({platform}).createDebugWorld();
    const terminal = new MemoryTerminal(TERMINAL_SIZE);
    const hostCommands = new MarbleHostCommandLog();
    await startCellsDemo(world, new AnsiCellPresenter(terminal), MARBLE_PROJECT);
    hostCommands.install(world);
    const driver = new MarbleDriver(world, hostCommands), config = driver.config;
    const marbleScreen = new MarbleScreen(terminal, TERMINAL_SIZE);
    const screen = () => marbleScreen.text();

    expect(await driver.startLevelFromTitle(FIRST_LEVEL_INDEX) && playFirstRoll(driver) && driver.won, "the first level is won on the way to the lanes");
    driver.release();
    driver.awaitResults();
    driver.tap(Key.Enter);
    driver.step();
    expect(await driver.levelLoaded() && driver.state.levelIndex === LANES_LEVEL_INDEX, `Enter after the first goal loads the lanes level (level index ${driver.state.levelIndex})`);
    const start = Vec.alloc3();
    Vec.copy(start, driver.state.checkpointUnits);
    const playsBefore = new Map(["bump.wav", "checkpoint.wav", "fall.wav", "goal.wav"].map(file => [file, hostCommands.playsOf(file).length]));
    const playsSinceLoad = (file: string) => hostCommands.playsOf(file).length - (playsBefore.get(file) ?? NOTHING);

    driver.step(SETTLE_FRAMES);
    expect(screen().includes("Time 0.0 s   Falls 0"), "the status line shows a stopped clock and no falls before any tilt");
    expect(screen().includes("Level 2: Lanes"), "the status line names the level");
    expect(driver.litMarkerCount() === ONE_LIT_PAD, `only the start pad is lit (${driver.litMarkerCount()} lit)`);
    expect(driver.marbleAt(start), "the marble starts on the level's start pad");
    expect(screen().includes(config.levels[LANES_LEVEL_INDEX].intro ?? config.hints.start.keys), `with a level cleared, the banner shows the line of this one before any tilt ("${driver.bannerShown()}")`);
    expect(hostCommands.playsOf("roll.wav").some(play => play.loop), "the rolling loop starts as a looping voice");

    expect(driver.follow(LANES_INTO_THE_LEFT_RAIL, () => playsSinceLoad("bump.wav") > NOTHING), "rolling hard into the left rail plays a bump");
    expect(driver.bannerShown() === "", `the opening banner goes once the board tilts ("${driver.bannerShown()}")`);
    const loudestBump = config.bump.volume * (1 + config.sounds.bump.volumeJitterFraction);
    expect(hostCommands.playsOf("bump.wav").every(play => play.gain > NOTHING && play.gain <= loudestBump), `bumps stay within the configured volume (${hostCommands.playsOf("bump.wav").map(play => play.gain.toFixed(2)).join(", ")})`);
    expect(driver.follow(LANES_TO_GAP) && rideLanesPlatform(driver) && driver.follow(LANES_TO_CHECKPOINT, () => playsSinceLoad("checkpoint.wav") > NOTHING), "the marble rolls through the first lanes, rides the platform and reaches the checkpoint");
    driver.step();
    expect(playsSinceLoad("checkpoint.wav") === ONE_PLAY, "reaching the checkpoint chimes once");
    expect(screen().includes(config.checkpointText), "the checkpoint banner shows");
    expect(!Vec.equals(start, driver.state.checkpointUnits) && driver.litMarkerCount() === ONE_LIT_PAD, `the checkpoint marker took over from the start pad (${driver.litMarkerCount()} lit)`);
    expect(hostCommands.gainChangesOf("roll.wav") > NOTHING && hostCommands.rateChangesOf("roll.wav") > NOTHING, `rolling changes the loop's volume and pitch (${hostCommands.gainChangesOf("roll.wav")} gain, ${hostCommands.rateChangesOf("roll.wav")} rate changes)`);
    expect(driver.state.elapsedMs > NOTHING, `the clock runs once the board tilts (${driver.state.elapsedMs.toFixed(0)} ms)`);

    driver.follow(LANES_INTO_HOLE, () => driver.state.falls > NO_FALLS);
    driver.release();
    driver.stepUntil(() => driver.state.falls > NO_FALLS);
    expect(driver.state.falls === ONE_FALL && playsSinceLoad("fall.wav") === ONE_PLAY, `rolling into the hole counts one fall and plays the fall sound (${driver.state.falls} falls)`);
    expect(driver.marbleAt(driver.state.checkpointUnits), "the fallen marble respawns on the checkpoint");
    expect(driver.bannerShown() === config.fallText, `the fall banner shows ("${driver.bannerShown()}")`);
    expect(playsSinceLoad("checkpoint.wav") === ONE_PLAY, "respawning on the checkpoint does not chime again");

    expect(driver.follow(LANES_ALONG_THE_LEDGE, () => driver.won), "the ledge along the far rail leads past the hole to the goal");
    driver.release();
    const wonAtMs = driver.state.elapsedMs;
    driver.awaitResults();
    expect(driver.won && playsSinceLoad("goal.wav") === ONE_PLAY, "the goal wins and plays its jingle once");
    expect(driver.state.elapsedMs === wonAtMs, "the clock stops at the goal");
    expect(screen().includes(config.levels[LANES_LEVEL_INDEX].name) && screen().includes(NEXT_LEVEL_LABEL) && screen().includes(config.results.firstClearText), "the results panel shows with a next level button");

    driver.tap(Key.R);
    driver.step();
    expect(driver.state.phase === MarblePhase.Loading, "R after the goal reloads the level");
    expect(await driver.levelLoaded(), "the reloaded level starts");
    const restarted = driver.state;
    expect(restarted.levelIndex === LANES_LEVEL_INDEX && restarted.falls === NO_FALLS && restarted.elapsedMs === NOTHING, "R restarts the same level with the starting state");
    expect(driver.marbleAt(restarted.checkpointUnits) && Vec.equals(restarted.checkpointUnits, start), "the restart puts the marble back on the start pad");
    expect(driver.litMarkerCount() === ONE_LIT_PAD, "after the restart only the start pad is lit");

    finishMarbleTest("marble lanes");
}

void main();
