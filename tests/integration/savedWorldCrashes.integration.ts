import {mkdirSync, rmSync} from "fs";
import {join} from "path";
import {Dice} from "../../src/engine/testing/dice";
import {endAfterMinutes, ItemWorldMode, ItemWorldServer, SECOND_MS} from "../support/savedWorlds/itemWorldReports";
import type {LoadedReport} from "../support/savedWorlds/itemWorldReports";
import {expect, finishTest, log} from "../support/integrationReport";
import {inTemporaryFolder} from "../support/temporaryFolder";
import {sleep, waitUntil} from "../support/waiting";

const SEED = Number(process.env.JSENGINE_CRASH_SEED ?? 20270102);
const ROUND_SCALE = Number(process.env.JSENGINE_CRASH_ROUND_SCALE ?? 1);
const NORMAL_ROUNDS = 8 * ROUND_SCALE;
const BUSY_ROUNDS = 20 * ROUND_SCALE;
const BIRTH_ROUNDS = 8 * ROUND_SCALE;
const NORMAL_LIFE_MS = 2500;
const BUSY_LIFE_MS = 500;
const BIRTH_LIFE_MS = 250;
const MOST_LOST_MS = 2000;
const MOST_MINUTES = 14;
const SEED_LIMIT = 1_000_000;
const STOP_LIMIT_MS = 5000;
const STOPPED_LOSS_MS = 100;
const TICKS_WHILE_SLOW = 50;
const SLOW_SECONDS = 7;

interface CrashTotals {
    rounds: number;
    duringASave: number;
    longestLossMs: number;
    wrong: string[];
}

function problemOf({isNew, items, differentItems, expectedItems}: LoadedReport): string | undefined {
    if (isNew) return items === 0 ? undefined : `a new world has ${items} items`;
    return items === expectedItems && differentItems === expectedItems ? undefined : `${items} items, ${differentItems} different ones, instead of ${expectedItems}`;
}

async function crashRounds(name: string, folder: string, mode: ItemWorldMode, rounds: number, longestLifeMs: number, dice: Dice): Promise<void> {
    const totals: CrashTotals = {rounds, duringASave: 0, longestLossMs: 0, wrong: []};
    let killedAtMs: number | undefined, livedMs = 0, wasSaved = false;
    for (let round = 0; round <= rounds; round++) {
        const server = new ItemWorldServer(folder, mode, dice.below(SEED_LIMIT)), loaded = await server.loadedReport(), problem = problemOf(loaded);
        if (problem !== undefined) totals.wrong.push(`round ${round}: ${problem}`);
        if (loaded.isNew && wasSaved) totals.wrong.push(`round ${round}: the saved world is gone`);
        if (killedAtMs !== undefined && !loaded.isNew) totals.longestLossMs = Math.max(totals.longestLossMs, Math.min(killedAtMs - loaded.savedAtMs, livedMs));
        const loadedAtMs = Date.now();
        await sleep(dice.below(longestLifeMs));
        const {isSaving, saves} = server;
        killedAtMs = await server.kill();
        livedMs = killedAtMs - loadedAtMs;
        if (isSaving) totals.duringASave++;
        wasSaved ||= saves > 0 || !loaded.isNew;
        if (!wasSaved) killedAtMs = undefined;
    }
    expect(totals.wrong.length === 0, `${name}: after each of ${rounds} kills every item is there once (${totals.duringASave} kills came during a save)${totals.wrong.length === 0 ? "" : `: ${totals.wrong.join("; ")}`}`);
    expect(totals.longestLossMs < MOST_LOST_MS, `${name}: at most ${totals.longestLossMs} ms were lost`);
}

async function birthRounds(parent: string, dice: Dice): Promise<void> {
    const wrong: string[] = [];
    let wasBorn = 0;
    for (let round = 0; round < BIRTH_ROUNDS; round++) {
        const folder = join(parent, `birth-${round}`), first = new ItemWorldServer(folder, ItemWorldMode.SaveWithoutPause, dice.below(SEED_LIMIT));
        await sleep(dice.below(BIRTH_LIFE_MS));
        await first.kill();
        const second = new ItemWorldServer(folder, ItemWorldMode.Normal, dice.below(SEED_LIMIT));
        try {
            const loaded = await second.loadedReport(), problem = problemOf(loaded);
            if (problem !== undefined) wrong.push(problem);
            if (!loaded.isNew) wasBorn++;
        } catch (error) {
            wrong.push(String(error));
        }
        await second.kill();
        rmSync(folder, {recursive: true, force: true});
    }
    expect(wrong.length === 0, `killed while the world was made: ${BIRTH_ROUNDS} times the next start works (${wasBorn} times with a saved world)${wrong.length === 0 ? "" : `: ${wrong.join("; ")}`}`);
}

async function checkStop(folder: string, signal: NodeJS.Signals): Promise<void> {
    const server = new ItemWorldServer(folder, ItemWorldMode.Normal, SEED);
    await server.loadedReport();
    await sleep(SECOND_MS / 2);
    const stoppedAtMs = Date.now();
    server.child.kill(signal);
    const exitCode = await server.exitCodeWithin(STOP_LIMIT_MS * 2), tookMs = Date.now() - stoppedAtMs;
    expect(exitCode === 0 && tookMs < STOP_LIMIT_MS && server.output.includes("The world was saved."), `${signal} saves and ends after ${tookMs} ms (exit code ${exitCode}): ${server.output.trim().split("\n").at(-1)}`);
    const next = new ItemWorldServer(folder, ItemWorldMode.Normal, SEED), loaded = await next.loadedReport();
    await next.kill();
    expect(problemOf(loaded) === undefined && stoppedAtMs - loaded.savedAtMs < STOPPED_LOSS_MS, `after ${signal} nothing is missing (saved ${stoppedAtMs - loaded.savedAtMs} ms before the signal)`);
}

async function checkCrashInAMove(folder: string): Promise<void> {
    const server = new ItemWorldServer(folder, ItemWorldMode.CrashInAMove, SEED);
    await server.loadedReport();
    const hasEnded = await waitUntil(() => server.hasEnded, STOP_LIMIT_MS * 2);
    if (!hasEnded) await server.kill();
    const next = new ItemWorldServer(folder, ItemWorldMode.Normal, SEED), loaded = await next.loadedReport();
    await next.kill();
    expect(hasEnded && problemOf(loaded) === undefined, `a tick that throws in the middle of a move ends the server, and the half move isn't saved (ended by itself: ${hasEnded}, ${problemOf(loaded) ?? "every item is there once"})`);
}

async function checkSlowDisk(folder: string): Promise<void> {
    const server = new ItemWorldServer(folder, ItemWorldMode.SlowDisk, SEED);
    await server.loadedReport();
    await waitUntil(() => server.seconds.length > SLOW_SECONDS, STOP_LIMIT_MS * 4);
    const slow = server.seconds.slice(1, SLOW_SECONDS), fewestTicks = Math.min(...slow.map(({ticks}) => ticks));
    expect(fewestTicks > TICKS_WHILE_SLOW, `with a disk that takes eight seconds the game runs on (at least ${fewestTicks} ticks in each second)`);
    expect(server.output.includes("IS NOT BEING SAVED") && server.seconds.some(({failureOrNone}) => failureOrNone !== undefined), "the log and the state say that the disk doesn't answer");
    await server.kill();
}

async function checkSecondServer(folder: string): Promise<void> {
    const first = new ItemWorldServer(folder, ItemWorldMode.Normal, SEED);
    await first.loadedReport();
    const second = new ItemWorldServer(folder, ItemWorldMode.Normal, SEED), exitCode = await second.exitCodeWithin(STOP_LIMIT_MS * 2);
    expect(exitCode === 1 && second.output.includes("another server is using it"), `a second server on the same world is refused (exit code ${exitCode}): ${second.output.trim()}`);
    const saves = first.saves;
    expect(await waitUntil(() => first.saves > saves, STOP_LIMIT_MS), "the first one goes on saving");
    await first.kill();
}

async function main(): Promise<void> {
    endAfterMinutes(MOST_MINUTES, () => undefined);
    log(`seed ${SEED}`);
    await inTemporaryFolder("jsengine-saved-world-crashes-", async parent => {
        const dice = new Dice(SEED), normal = join(parent, "normal"), busy = join(parent, "busy"), slow = join(parent, "slow");
        for (const folder of [normal, busy, slow]) mkdirSync(folder);
        await crashRounds("one save a second", normal, ItemWorldMode.Normal, NORMAL_ROUNDS, NORMAL_LIFE_MS, dice);
        await crashRounds("one save after the other", busy, ItemWorldMode.SaveWithoutPause, BUSY_ROUNDS, BUSY_LIFE_MS, dice);
        await birthRounds(parent, dice);
        await checkStop(normal, "SIGTERM");
        await checkStop(normal, "SIGINT");
        await checkCrashInAMove(normal);
        await checkSecondServer(normal);
        await checkSlowDisk(slow);
    });
    finishTest("saved world crash test");
}

void main();
