import {loadMarbleLevel} from "../../../demo/marble/scripts/sceneFlow";
import {loadedSettingsOf} from "../../../demo/marble/scripts/loadedSettings";
import type {MarbleSample} from "../../support/marble/driver";
import {BUMPER_ALLEY_SOUTH_LANE} from "../../support/marble/levelRoutes";
import {flagMesh, partTallies, platformTriangles, ripplesShown} from "../../support/marble/looks";
import {expect, finishMarbleTest} from "../../support/marble/report";
import {progressStore, startCellsMarble, startPixelsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const BUMPER_ALLEY_LEVEL = 5;
const CITADEL_LEVEL = 23;
const UNLOCKED_LEVELS = ["bumper-alley", "citadel"];
const SETTLE_FRAMES = 10;
const WAVE_FRAMES = 20;
const RIPPLES_GONE_FRAMES = 120;
const PLAIN_BOX_TRIANGLES = 12;
const NONE = 0;

async function startLevel({driver, world}: MarbleSession, levelIndex: number): Promise<void> {
    loadMarbleLevel(world, levelIndex);
    expect(await driver.levelLoaded(), `level ${levelIndex + 1} starts`);
    driver.step(SETTLE_FRAMES);
}

function checkEveryPieceDressed({world}: MarbleSession, when: string): void {
    for (const {part, found, wanted} of partTallies(world)) expect(found === wanted, `${when}: every piece has its ${part}, with none left over (${found} of ${wanted})`);
}

async function checkPixels(): Promise<void> {
    const session = await startPixelsMarble(progressStore([], UNLOCKED_LEVELS)), {driver, world} = session;
    expect(await driver.titleLoaded(), "pixels: the title loads");
    await startLevel(session, CITADEL_LEVEL);
    checkEveryPieceDressed(session, "Citadel");
    expect(platformTriangles(world) > PLAIN_BOX_TRIANGLES, "the moving platform wears its planks");
    const flag = flagMesh(world);
    driver.step(WAVE_FRAMES);
    expect(flagMesh(world) !== flag, "the goal flag waves");
    loadedSettingsOf(world).fullEffects = false;
    driver.step(RIPPLES_GONE_FRAMES);
    const still = flagMesh(world);
    driver.step(WAVE_FRAMES);
    expect(flagMesh(world) === still && ripplesShown(world) === NONE, "reduced effects hold the flag still and leave out the rings");
    loadedSettingsOf(world).fullEffects = true;
    await startLevel(session, BUMPER_ALLEY_LEVEL);
    checkEveryPieceDressed(session, "Bumper Alley after Citadel");
    world.stop();
}

async function rollDownTheSouthLane(session: MarbleSession): Promise<MarbleSample> {
    expect(await session.driver.titleLoaded(), "the title loads");
    await startLevel(session, BUMPER_ALLEY_LEVEL);
    expect(session.driver.follow(BUMPER_ALLEY_SOUTH_LANE), "the bot rolls down the south lane");
    return session.driver.marble();
}

async function checkSamePhysics(): Promise<void> {
    const cells = await startCellsMarble(progressStore([], UNLOCKED_LEVELS)), plain = await rollDownTheSouthLane(cells);
    expect(partTallies(cells.world).every(({found}) => found === NONE), "cells keeps its plain models");
    cells.world.stop();
    const pixels = await startPixelsMarble(progressStore([], UNLOCKED_LEVELS)), dressed = await rollDownTheSouthLane(pixels);
    pixels.world.stop();
    expect(plain.x === dressed.x && plain.y === dressed.y && plain.z === dressed.z, `the marble ends up in the same place with either look (${plain.x.toFixed(4)}, ${plain.z.toFixed(4)} and ${dressed.x.toFixed(4)}, ${dressed.z.toFixed(4)})`);
}

async function main(): Promise<void> {
    await checkPixels();
    await checkSamePhysics();
    finishMarbleTest("marble looks");
}

void main();
