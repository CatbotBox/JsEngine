import {loadMarbleLevel} from "../../../demo/marble/scripts/sceneFlow";
import type {MarbleDriver} from "../../support/marble/driver";
import {BUMPER_ALLEY_MIDDLE_LANE, BUMPER_ALLEY_SOUTH_LANE} from "../../support/marble/levelRoutes";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {CELLS_SIZE, PIXEL_SCREEN, progressStore, startCellsMarble, startPixelsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const BUMPER_ALLEY_LEVEL = 5;
const UNLOCKED_LEVELS = ["bumper-alley"];
const CELLS_STEP_BUDGET_MS = 4;
const PIXELS_STEP_BUDGET_MS = 16;
const BROKEN_BUDGET_FACTOR = 4;
const MIN_MEASURED_FRAMES = 300;
const WARM_UP_FRAMES = 30;
const P95_FRACTION = 0.95;
const MS_DECIMALS = 2;

interface StepTimes {
    readonly frames: number;
    readonly meanMs: number;
    readonly p95Ms: number;
    readonly maxMs: number;
}

function stepTimesOf(timesMs: readonly number[]): StepTimes {
    const sorted = [...timesMs].sort((first, second) => first - second);
    const meanMs = sorted.reduce((sum, value) => sum + value, 0) / sorted.length;
    return {frames: sorted.length, meanMs, p95Ms: sorted[Math.floor(sorted.length * P95_FRACTION)] ?? Number.NaN, maxMs: sorted[sorted.length - 1] ?? Number.NaN};
}

function rollThroughTheBumpers(driver: MarbleDriver): boolean {
    return driver.follow(BUMPER_ALLEY_SOUTH_LANE) && driver.follow(BUMPER_ALLEY_MIDDLE_LANE);
}

async function measure(label: string, session: MarbleSession, budgetMs: number): Promise<void> {
    const {driver, world} = session;
    expect(await driver.titleLoaded(), `${label}: the title loads`);
    loadMarbleLevel(world, BUMPER_ALLEY_LEVEL);
    expect(await driver.levelLoaded(), `${label}: Bumper Alley starts`);
    driver.step(WARM_UP_FRAMES);
    driver.startTimingSteps();
    const rolled = rollThroughTheBumpers(driver);
    const times = stepTimesOf(driver.takeStepTimesMs());
    driver.release();
    log(`${label}: Bumper Alley, ${world.enabledEntityCount} entities, ${times.frames} frames: step mean ${times.meanMs.toFixed(MS_DECIMALS)} ms, p95 ${times.p95Ms.toFixed(MS_DECIMALS)} ms, max ${times.maxMs.toFixed(MS_DECIMALS)} ms (budget ${budgetMs} ms)`);
    expect(rolled && times.frames >= MIN_MEASURED_FRAMES, `${label}: the marble rolls through the south and middle lanes (${times.frames} frames)`);
    expect(times.meanMs < budgetMs * BROKEN_BUDGET_FACTOR, `${label}: the mean step stays under ${BROKEN_BUDGET_FACTOR}x the budget (${times.meanMs.toFixed(MS_DECIMALS)} ms)`);
    world.stop();
}

async function main(): Promise<void> {
    await measure(`cells ${CELLS_SIZE.columns}x${CELLS_SIZE.rows}`, await startCellsMarble(progressStore([], UNLOCKED_LEVELS)), CELLS_STEP_BUDGET_MS);
    await measure(`pixels ${PIXEL_SCREEN.columns}x${PIXEL_SCREEN.rows}`, await startPixelsMarble(progressStore([], UNLOCKED_LEVELS)), PIXELS_STEP_BUDGET_MS);
    finishMarbleTest("marble perf");
}

void main();
