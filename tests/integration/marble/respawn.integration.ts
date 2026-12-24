import {Vec} from "../../../src/engine/math";
import {loadMarbleLevel} from "../../../demo/marble/scripts/sceneFlow";
import {FRAME_MS} from "../../support/marble/driver";
import {brightnessOf, ghostOf, marbleLookOf, markerColorsOf, sparkleCount, sparklesIn} from "../../support/marble/effects";
import {LANES_INTO_HOLE, LANES_TO_CHECKPOINT, LANES_TO_GAP, rideLanesPlatform} from "../../support/marble/levelRoutes";
import {expect, finishMarbleTest} from "../../support/marble/report";
import {progressStore, startCellsMarble} from "../../support/marble/session";

const LANES_LEVEL = 1;
const SETTLE_FRAMES = 10;
const NONE = 0;
const RESPAWN_FRAME = 1;
const NO_FALLS = 0;
const FLOOR_TOP_UNITS = 0;
const POSITION_TOLERANCE_UNITS = 0.05;
const CHECKPOINT_FILE = "checkpoint.wav";
const UNLOCKED_LEVELS = ["first-roll", "lanes"];

async function main(): Promise<void> {
    const session = await startCellsMarble(progressStore([], UNLOCKED_LEVELS));
    const driver = session.driver, world = session.world, config = driver.config;
    const drop = config.respawnDrop;
    const litOnly = () => markerColorsOf(world).filter(color => color !== config.checkpointIdleColor);
    expect(await driver.titleLoaded(), "the title loads");
    loadMarbleLevel(world, LANES_LEVEL);
    expect(await driver.levelLoaded(), "the lanes start");
    driver.step(SETTLE_FRAMES);
    const restColor = marbleLookOf(world).color;
    expect(litOnly().length === 1 && litOnly()[0] === config.checkpointLitColor && !ghostOf(world).shown, "the start pad is lit and no drop-in shows at the start");

    const chimes = () => session.hostCommands.playsOf(CHECKPOINT_FILE).length;
    const reached = driver.follow(LANES_TO_GAP) && rideLanesPlatform(driver) && driver.follow(LANES_TO_CHECKPOINT, () => chimes() > NONE);
    expect(reached && chimes() > NONE, "the marble reaches the lanes checkpoint");
    expect(litOnly().length === 1 && litOnly()[0] !== config.checkpointLitColor, "the new checkpoint pad flashes brighter than its lit colour");
    expect(brightnessOf(litOnly()[0]) > brightnessOf(config.checkpointLitColor), "the flash is brighter than the lit colour");
    expect(sparkleCount(world) > NONE, `the checkpoint gives off sparkles (${sparkleCount(world)})`);
    driver.stepUntil(() => driver.state.padFlashRemainingMs === NONE);
    driver.step();
    expect(litOnly().length === 1 && litOnly()[0] === config.checkpointLitColor, "the flash settles to the lit colour");
    const checkpoint = Vec.alloc3();
    Vec.copy(checkpoint, driver.state.checkpointUnits);

    let darkest = brightnessOf(restColor);
    driver.follow(LANES_INTO_HOLE, () => {
        if (driver.marble().y < FLOOR_TOP_UNITS) darkest = Math.min(darkest, brightnessOf(marbleLookOf(world).color));
        return driver.state.falls > NO_FALLS;
    });
    driver.release();
    driver.stepUntil(() => {
        if (driver.state.falls === NO_FALLS) darkest = Math.min(darkest, brightnessOf(marbleLookOf(world).color));
        return driver.state.falls > NO_FALLS;
    });
    expect(driver.state.falls > NO_FALLS && darkest < brightnessOf(restColor), "the marble fades as it sinks through the hole");

    const ghostAtRespawn = ghostOf(world), marble = driver.marble();
    expect(driver.marbleAt(checkpoint) && Math.abs(marble.y - Vec.y(checkpoint)) < POSITION_TOLERANCE_UNITS, "the marble itself respawns exactly on the checkpoint, not above it");
    expect(driver.state.dropInRemainingMs > NONE && !marbleLookOf(world).meshShown, "during the drop-in the marble's own mesh is hidden");
    expect(ghostAtRespawn.shown && ghostAtRespawn.y > marble.y, `a drop-in marble shows above the checkpoint (${ghostAtRespawn.y.toFixed(2)} > ${marble.y.toFixed(2)})`);
    expect(marbleLookOf(world).color === restColor, "the respawned marble has its colour back");

    let falling = true, previousY = ghostAtRespawn.y, framesDropping = RESPAWN_FRAME;
    while (driver.state.dropInRemainingMs > NONE && framesDropping * FRAME_MS <= drop.dropMs) {
        driver.step();
        framesDropping++;
        const ghost = ghostOf(world);
        if (ghost.shown && ghost.y > previousY) falling = false;
        if (ghost.shown) previousY = ghost.y;
    }
    expect(falling, "the drop-in falls steadily");
    expect(driver.state.dropInRemainingMs === NONE && framesDropping * FRAME_MS >= drop.dropMs, `the drop-in lasts the configured ${drop.dropMs} ms (${(framesDropping * FRAME_MS).toFixed(0)} ms with the respawn frame)`);
    const landedGhost = ghostOf(world);
    expect(Math.abs(landedGhost.x - driver.marble().x) < POSITION_TOLERANCE_UNITS && Math.abs(landedGhost.z - driver.marble().z) < POSITION_TOLERANCE_UNITS && driver.marbleAt(checkpoint), "the drop-in lands on the checkpoint");
    driver.step();
    expect(!ghostOf(world).shown && marbleLookOf(world).meshShown, "after landing the real marble shows again");
    expect(driver.state.padFlashRemainingMs > NONE && litOnly()[0] !== config.checkpointLitColor, "the landing flashes the pad");
    expect(sparkleCount(world) >= sparklesIn(drop.landingBurst), `the landing rings the pad with sparkles (${sparkleCount(world)})`);
    expect(driver.state.shakeRemainingMs > NONE, "the landing settles the view with a small shake");
    driver.stepUntil(() => driver.state.padFlashRemainingMs === NONE && driver.state.shakeRemainingMs === NONE);
    driver.step();
    expect(litOnly()[0] === config.checkpointLitColor, "the landing flash settles back to the lit colour");
    finishMarbleTest("marble respawn");
}

void main();
