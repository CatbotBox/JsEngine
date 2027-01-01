import {App, EntityQuery, NULL_ENTITY} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {Key} from "../../../src/engine/input";
import {MS_PER_SECOND, Vec} from "../../../src/engine/math";
import {inflate} from "../../../src/engine/rendering/3d";
import {SceneLoader} from "../../../src/engine/scene";
import {MemoryPlatform, MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter, nodePlatform} from "../../../src/hosts/terminal";
import {Gem, MovingPlatform, PlatformAxis} from "../../../demo/marble/scripts/components";
import {MarblePhase} from "../../../demo/marble/generated/resources";
import {MarbleMenuAction} from "../../../demo/marble/scripts/menuComponents";
import {MARBLE_PROJECT, startCellsDemo} from "../../support/demoProjects";
import {MarbleHostCommandLog} from "../../support/marble/hostCommandLog";
import {MarbleDriver} from "../../support/marble/driver";
import type {PlatformTravel} from "../../support/marble/driver";
import {
    LABYRINTH_INTO_HOLE,
    playBumperAlley,
    playFerries,
    playFirstRoll,
    playGrandTour,
    playLabyrinthFromMiddleCheckpoint,
    playLabyrinthToMiddleCheckpoint,
    playLanes,
    playSlipstream,
    playSummitFromPlateau,
    playSummitToPlateau,
    SUMMIT_OFF_THE_WALKWAY,
} from "../../support/marble/levelRoutes";
import {playClockwork, playSwitchback, playThinIce, playWindmills} from "../../support/marble/world2Routes";
import {WORLD3_PLAYS} from "../../support/marble/world3Routes";
import {playBreakwater, playCitadel, playHourglass, playNautilus, playSkiJump, playTurnstile} from "../../support/marble/world4Routes";
import {playThrough} from "../../support/marble/worldPlays";
import {MarbleScreen} from "../../support/marble/screen";
import {expect, finishMarbleTest, log} from "../../support/marble/report";

const TERMINAL_SIZE = {columns: 80, rows: 24};
const SETTLE_FRAMES = 30;
const FIRST_LEVEL_INDEX = 0;
const NO_FALLS = 0;
const ONE_FALL = 1;
const NOTHING = 0;
const LEVEL_NUMBER_OFFSET = 1;
const ONE_LIT_PAD = 1;
const ONE_AXIS = 1;
const TIME_DECIMALS = 1;
const UNNAMED = "";
const TRAVEL_END_TOLERANCE_UNITS = 0.05;
const STILL_AXIS_TOLERANCE_UNITS = 1e-4;
const LABYRINTH_LEVEL_INDEX = 2;
const FERRIES_LEVEL_INDEX = 3;
const SUMMIT_LEVEL_INDEX = 4;
const PLATEAU_FLOOR_UNITS = 0.4;
const NEXT_LEVEL_LABEL = "Next level";
const LINE_BREAK = "\n";
const AXIS_INDEX: Record<PlatformAxis, number> = {[PlatformAxis.X]: 0, [PlatformAxis.Y]: 1, [PlatformAxis.Z]: 2};

interface LevelPlay {
    readonly play: (driver: MarbleDriver) => boolean;
}

interface PlatformRange {
    readonly name: string;
    readonly axis: PlatformAxis;
    readonly minUnits: number;
    readonly maxUnits: number;
}

function gemsInScene(world: DebugWorld): number {
    let gems = NOTHING;
    new EntityQuery(world, [Gem]).stream({read: {gem: Gem}}).consume(() => {
        gems++;
    });
    return gems;
}

function platformRanges(world: DebugWorld): PlatformRange[] {
    const ranges: PlatformRange[] = [];
    new EntityQuery(world, [MovingPlatform]).stream({read: {platform: MovingPlatform}}, {includeEntity: true}).consume(row => {
        ranges.push({name: world.entityManager.nameOf(row.entity) ?? UNNAMED, axis: row.platform.axis, minUnits: row.platform.minUnits, maxUnits: row.platform.maxUnits});
    });
    return ranges;
}

function travelsOnlyItsAxis(travel: PlatformTravel, range: PlatformRange): boolean {
    const along = AXIS_INDEX[range.axis];
    const reachesEnds = Math.abs(travel.lowest[along] - range.minUnits) <= TRAVEL_END_TOLERANCE_UNITS && Math.abs(travel.highest[along] - range.maxUnits) <= TRAVEL_END_TOLERANCE_UNITS;
    const othersStill = travel.lowest.every((lowest, axis) => axis === along || Math.abs(travel.highest[axis] - lowest) <= STILL_AXIS_TOLERANCE_UNITS);
    return reachesEnds && othersStill;
}

function describeTravel(travel: PlatformTravel | undefined): string {
    if (travel === undefined) return "never seen";
    return `${travel.lowest.map(value => value.toFixed(2)).join(",")} .. ${travel.highest.map(value => value.toFixed(2)).join(",")}`;
}

function playLabyrinthWithAFall(driver: MarbleDriver): boolean {
    const reached = playLabyrinthToMiddleCheckpoint(driver);
    const checkpoint = Vec.alloc3();
    Vec.copy(checkpoint, driver.state.checkpointUnits);
    driver.follow(LABYRINTH_INTO_HOLE, () => driver.state.falls > NO_FALLS);
    driver.release();
    driver.stepUntil(() => driver.state.falls > NO_FALLS);
    expect(reached && driver.state.falls === ONE_FALL, `rolling into a labyrinth hole after the middle checkpoint counts one fall (${driver.state.falls} falls)`);
    expect(Vec.equals(checkpoint, driver.state.checkpointUnits) && driver.marbleAt(checkpoint), "the marble respawns on the labyrinth's middle checkpoint");
    return playLabyrinthFromMiddleCheckpoint(driver);
}

function playSummitWithAFall(driver: MarbleDriver): boolean {
    const climbed = playSummitToPlateau(driver);
    const checkpoint = Vec.alloc3();
    Vec.copy(checkpoint, driver.state.checkpointUnits);
    expect(climbed && Vec.y(checkpoint) > PLATEAU_FLOOR_UNITS && driver.marble().y > PLATEAU_FLOOR_UNITS, `the marble climbs the ramp to the plateau checkpoint at full tilt (marble y ${driver.marble().y.toFixed(2)})`);
    driver.follow(SUMMIT_OFF_THE_WALKWAY, () => driver.state.falls > NO_FALLS);
    driver.release();
    driver.stepUntil(() => driver.state.falls > NO_FALLS);
    expect(driver.state.falls === ONE_FALL, `rolling off the raised walkway counts one fall (${driver.state.falls} falls)`);
    expect(driver.marbleAt(checkpoint), "the marble respawns on the plateau checkpoint");
    driver.step(SETTLE_FRAMES);
    expect(driver.marble().y > PLATEAU_FLOOR_UNITS, `the respawned marble rests on the plateau (y ${driver.marble().y.toFixed(2)})`);
    return playSummitFromPlateau(driver);
}

const LEVEL_PLAYS: readonly LevelPlay[] = [
    {play: playFirstRoll},
    {play: playLanes},
    {play: playLabyrinthWithAFall},
    {play: playFerries},
    {play: playSummitWithAFall},
    {play: playBumperAlley},
    {play: playSlipstream},
    {play: playGrandTour},
    {play: playSwitchback},
    {play: playThinIce},
    {play: playWindmills},
    {play: playClockwork},
    ...WORLD3_PLAYS.map(play => ({play: playThrough(play)})),
    {play: playNautilus},
    {play: playTurnstile},
    {play: playBreakwater},
    {play: playSkiJump},
    {play: playHourglass},
    {play: playCitadel},
];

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
    const scenes = world.resources.get(SceneLoader);
    expect(config.levels.length === LEVEL_PLAYS.length, `the config lists ${LEVEL_PLAYS.length} levels (${config.levels.length})`);
    expect(await driver.titleLoaded(), "the game opens on the title screen");
    expect(await driver.startLevelFromTitle(FIRST_LEVEL_INDEX), "Enter on the title starts the first level");

    for (let index = 0; index < config.levels.length; index++) {
        const level = config.levels[index], label = `level ${index + LEVEL_NUMBER_OFFSET} (${level.name})`;
        driver.step(SETTLE_FRAMES);
        driver.forgetPlatformTravel();
        const state = driver.state;
        expect(state.levelIndex === index && scenes.active()?.path === level.scenePath, `${label} is the active scene (${scenes.active()?.path})`);
        expect(state.phase === MarblePhase.Playing && state.elapsedMs === NOTHING && state.falls === NO_FALLS, `${label} starts with a stopped clock and no falls`);
        expect(driver.marbleAt(state.checkpointUnits) && driver.litMarkerCount() === ONE_LIT_PAD, `${label} puts the marble and the lit checkpoint on its start pad`);
        expect(screen().includes(`Level ${index + LEVEL_NUMBER_OFFSET}: ${level.name}   Time 0.0 s   Falls 0   Gems 0/${level.gemCount}`), `${label} names itself on the status line`);
        if (index === FIRST_LEVEL_INDEX) expect(driver.bannerShown() === config.hints.start.keys && screen().includes(config.hints.start.keys), `${label} shows the how-to-play banner`);
        else expect(level.intro !== undefined && driver.bannerShown() === level.intro && screen().includes(level.intro), `${label} opens with its own line ("${driver.bannerShown()}")`);
        expect(gemsInScene(world) === level.gemCount, `${label} holds its ${level.gemCount} gems (${gemsInScene(world)})`);

        const won = LEVEL_PLAYS[index].play(driver);
        driver.release();
        expect(won && driver.won, `the bot completes ${label} (${(state.elapsedMs / MS_PER_SECOND).toFixed(TIME_DECIMALS)} s, ${state.falls} falls)`);
        const wonAtMs = state.elapsedMs;
        driver.awaitResults();
        expect(state.elapsedMs === wonAtMs && wonAtMs > NOTHING, `${label}'s clock stops at the goal`);
        const lastLevel = index + LEVEL_NUMBER_OFFSET === config.levels.length;
        expect(screen().includes(`Time ${(wonAtMs / MS_PER_SECOND).toFixed(TIME_DECIMALS)} s`) && screen().includes(config.results.firstClearText), `${label} shows its results with the time and a first clear`);
        expect(screen().includes(NEXT_LEVEL_LABEL) !== lastLevel, `${label}'s results ${lastLevel ? "have no" : "offer a"} next level`);
        expect(screen().includes(config.results.allClearedText) === lastLevel, `${label}'s results ${lastLevel ? "say" : "do not say"} every level is cleared`);
        expect(driver.focusedButton()?.action === (lastLevel ? MarbleMenuAction.OpenEnding : MarbleMenuAction.NextLevel), `${label}'s results focus ${lastLevel ? "the ending" : "the next level"}`);

        if (index === FERRIES_LEVEL_INDEX) {
            for (const range of platformRanges(world)) {
                const travel = driver.travels.get(range.name);
                expect(travel !== undefined && travelsOnlyItsAxis(travel, range), `${range.name} travels only along ${range.axis} between ${range.minUnits} and ${range.maxUnits} (${describeTravel(travel)})`);
            }
            expect(new Set(platformRanges(world).map(range => range.axis)).size > ONE_AXIS, "the ferries level moves platforms along more than one axis");
        }
        if (index === LABYRINTH_LEVEL_INDEX || index === SUMMIT_LEVEL_INDEX) expect(state.falls === ONE_FALL, `${label} counts its one deliberate fall`);

        if (lastLevel) driver.focusButton(MarbleMenuAction.LevelSelect);
        driver.tap(Key.Enter);
        driver.step();
        if (lastLevel) {
            expect(await driver.titleLoaded(), `Level select after ${label}'s goal goes back to the level select`);
        } else {
            expect(driver.state.phase === MarblePhase.Loading, `Enter after ${label}'s goal loads the next level`);
            expect(await driver.levelLoaded(), `the level after ${label} starts`);
        }
        log(`     ${label} done`);
    }

    const openRows = new Set<number>(), timedRows = new Set<number>();
    config.levelSets.forEach(() => {
        const lines = screen().split(LINE_BREAK);
        config.levels.forEach((level, index) => {
            const button = driver.button(MarbleMenuAction.StartLevel, index);
            if (button !== NULL_ENTITY && !driver.isDisabled(button) && screen().includes(level.name)) openRows.add(index);
            if (lines.some(line => line.includes(level.name) && line.includes(" s "))) timedRows.add(index);
        });
        driver.press(Key.Right);
    });
    expect(openRows.size === config.levels.length, `after the last level every level on the title's pages is unlocked (${openRows.size})`);
    expect(timedRows.size === config.levels.length, `the title lists a best time on every level's row (${timedRows.size})`);

    finishMarbleTest("marble levels");
}

void main();
