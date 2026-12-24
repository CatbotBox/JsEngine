import {NULL_ENTITY} from "../../../src/engine/core";
import {secondsText} from "../../../demo/marble/scripts/levels";
import {MarbleMenuAction} from "../../../demo/marble/scripts/menuComponents";
import {FRAME_MS} from "../../support/marble/driver";
import {goalPadColor, sparkleCount, sparklesIn} from "../../support/marble/effects";
import {playFirstRoll} from "../../support/marble/levelRoutes";
import {expect, finishMarbleTest} from "../../support/marble/report";
import {progressStore, startCellsMarble} from "../../support/marble/session";

const FIRST_LEVEL = 0;
const NONE = 0;
const NOTHING_MS = 0;
const MAX_WAIT_FRAMES = 600;

async function main(): Promise<void> {
    const session = await startCellsMarble(progressStore([], []));
    const driver = session.driver, world = session.world, celebration = driver.config.goalCelebration;
    expect(await driver.startLevelFromTitle(FIRST_LEVEL) && playFirstRoll(driver) && driver.won, "the first level is won");
    driver.release();
    const wonAtMs = driver.state.elapsedMs;
    expect(driver.state.celebrationRemainingMs > NOTHING_MS && driver.state.celebrationRemainingMs <= celebration.resultsDelayMs, `the goal starts a ${celebration.resultsDelayMs} ms celebration`);
    const speedAtGoal = Math.hypot(driver.marble().vx, driver.marble().vz);
    driver.step();
    expect(sparkleCount(world) === sparklesIn(celebration.burst), `the goal pad bursts into ${sparklesIn(celebration.burst)} sparkles (${sparkleCount(world)})`);

    let waitedMs = FRAME_MS, pulsed = false, clockHeld = true, mostSparkles = sparkleCount(world);
    while (driver.button(MarbleMenuAction.NextLevel) === NULL_ENTITY && waitedMs < MAX_WAIT_FRAMES * FRAME_MS) {
        if (goalPadColor(world) !== celebration.padColor) pulsed = true;
        mostSparkles = Math.max(mostSparkles, sparkleCount(world));
        if (driver.state.elapsedMs !== wonAtMs) clockHeld = false;
        driver.step();
        waitedMs += FRAME_MS;
    }
    const shownAfterMs = waitedMs;
    expect(shownAfterMs >= celebration.resultsDelayMs, `the results panel waits for the celebration (${shownAfterMs.toFixed(0)} ms >= ${celebration.resultsDelayMs} ms)`);
    expect(driver.button(MarbleMenuAction.NextLevel) !== NULL_ENTITY, "the results panel opens after the celebration");
    expect(pulsed, "the goal pad pulses during the celebration");
    expect(clockHeld, "the clock stays stopped at the goal moment through the celebration");
    expect(mostSparkles === sparklesIn(celebration.burst), "no sparkles are added after the burst");
    expect(Math.hypot(driver.marble().vx, driver.marble().vz) < speedAtGoal || speedAtGoal === NONE, "the marble slows into the pad");
    driver.awaitResults();
    expect(sparkleCount(world) === NONE, `every sparkle expires by the time the results show (${sparkleCount(world)} left)`);
    expect(goalPadColor(world) === celebration.padColor, "the goal pad settles back to its colour");
    expect(driver.state.elapsedMs === wonAtMs && wonAtMs > NOTHING_MS, "the time on the results is the goal moment");
    expect(session.screen().includes(`Time ${secondsText(wonAtMs)} s`), "the results show the time at the goal");
    finishMarbleTest("marble celebration");
}

void main();
