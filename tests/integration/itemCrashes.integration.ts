import {mkdirSync} from "fs";
import {join} from "path";
import {Dice} from "../../src/engine/testing/dice";
import {expect, finishTest, log} from "../support/integrationReport";
import {endAfterMinutes, ItemWorldMode, ItemWorldServer} from "../support/savedWorlds/itemWorldReports";
import type {LoadedReport} from "../support/savedWorlds/itemWorldReports";
import {inTemporaryFolder} from "../support/temporaryFolder";
import {sleep, waitUntil} from "../support/waiting";

const SERVER_SCRIPT = join(__dirname, "..", "support", "items", "itemBagsServer.ts");
const SEED = Number(process.env.JSENGINE_CRASH_SEED ?? 20270102);
const ROUND_SCALE = Number(process.env.JSENGINE_CRASH_ROUND_SCALE ?? 1);
const NORMAL_ROUNDS = 6 * ROUND_SCALE;
const BUSY_ROUNDS = 20 * ROUND_SCALE;
const NORMAL_LIFE_MS = 2500;
const BUSY_LIFE_MS = 500;
const SEED_LIMIT = 1_000_000;
const MOST_MINUTES = 14;
const CRASH_LIMIT_MS = 10_000;

function problemOf({isNew, items, differentItems, expectedItems}: LoadedReport): string | undefined {
    if (isNew) return items === 0 ? undefined : `a new world has ${items} tools`;
    if (items < 0) return "what was made minus what was used isn't what exists";
    return items === expectedItems && differentItems === expectedItems ? undefined : `${items} tools, ${differentItems} different ones, instead of ${expectedItems}`;
}

async function crashRounds(name: string, folder: string, mode: ItemWorldMode, rounds: number, longestLifeMs: number, dice: Dice): Promise<void> {
    const wrong: string[] = [];
    let duringASave = 0, alarms = 0, checked = 0;
    for (let round = 0; round <= rounds; round++) {
        const server = new ItemWorldServer(folder, mode, dice.below(SEED_LIMIT), SERVER_SCRIPT), loaded = await server.loadedReport(), problem = problemOf(loaded);
        if (problem !== undefined) wrong.push(`round ${round}: ${problem}`);
        if (!loaded.isNew) checked++;
        await sleep(dice.below(longestLifeMs));
        if (server.isSaving) duringASave++;
        await server.kill();
        if (server.output.includes("DON'T ADD UP")) alarms++;
    }
    expect(wrong.length === 0 && alarms === 0, `${name}: after ${checked} of ${rounds} kills with a saved world, every tool exists once and all items add up (${duringASave} kills came during a save, ${alarms} alarms)${wrong.length === 0 ? "" : `: ${wrong.join("; ")}`}`);
}

async function checkMistakeInATrade(folder: string): Promise<void> {
    const server = new ItemWorldServer(folder, ItemWorldMode.CrashInAMove, SEED, SERVER_SCRIPT);
    await server.loadedReport();
    const hasEnded = await waitUntil(() => server.hasEnded, CRASH_LIMIT_MS);
    if (!hasEnded) await server.kill();
    const next = new ItemWorldServer(folder, ItemWorldMode.Normal, SEED, SERVER_SCRIPT), problem = problemOf(await next.loadedReport());
    await next.kill();
    expect(hasEnded && server.output.includes("between the two halves of a trade") && problem === undefined, `a mistake in the middle of a trade ends the server and leaves no half trade (${problem ?? "everything is there once"})`);
}

async function main(): Promise<void> {
    endAfterMinutes(MOST_MINUTES, () => undefined);
    log(`seed ${SEED}`);
    await inTemporaryFolder("jsengine-item-crashes-", async parent => {
        const dice = new Dice(SEED), normal = join(parent, "normal"), busy = join(parent, "busy");
        for (const folder of [normal, busy]) mkdirSync(folder);
        await crashRounds("one save a second", normal, ItemWorldMode.Normal, NORMAL_ROUNDS, NORMAL_LIFE_MS, dice);
        await crashRounds("one save after the other", busy, ItemWorldMode.SaveWithoutPause, BUSY_ROUNDS, BUSY_LIFE_MS, dice);
        await checkMistakeInATrade(normal);
    });
    finishTest("item crash test");
}

void main();
