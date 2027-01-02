import {spawnSync} from "child_process";
import {mkdirSync, rmSync, statfsSync, writeFileSync} from "fs";
import {join} from "path";
import {endAfterMinutes, ItemWorldMode, ItemWorldServer} from "../tests/support/savedWorlds/itemWorldReports";
import {expect, finishTest, log, skipFile} from "../tests/support/integrationReport";
import {inTemporaryFolder} from "../tests/support/temporaryFolder";
import {waitUntil} from "../tests/support/waiting";

const MAC_PLATFORM = "darwin";
const SEED = 20270102;
const DISK_SIZE = "12m";
const FILLER_PART = Buffer.alloc(4096, 1);
const WAIT_MS = 40_000;
const TICKS_WHILE_FAILING = 50;
const SECONDS_WHILE_FAILING = 6;
const MOST_LOST_MS = 2000;
const COMMAND_LIMIT_MS = 60_000;
const MOST_MINUTES = 8;
const REFUSED_EXIT_CODE = 1;

function run(command: string, ...args: readonly string[]): string {
    const {status, stdout, stderr} = spawnSync(command, args, {encoding: "utf8", timeout: COMMAND_LIMIT_MS});
    if (status !== 0) throw new Error(`${command} ${args.join(" ")} failed: ${stderr}`);
    return stdout;
}

function fillDisk(folder: string): string {
    const filler = join(folder, "filler");
    try {
        for (;;) writeFileSync(filler, FILLER_PART, {flag: "a"});
    } catch (error) {
        log(`the disk is full: ${(error as NodeJS.ErrnoException).code}, ${statfsSync(folder).bavail} blocks free`);
    }
    return filler;
}

async function expectRunsOn(name: string, server: ItemWorldServer): Promise<void> {
    expect(await waitUntil(() => server.seconds.at(-1)?.failureOrNone !== undefined, WAIT_MS), `${name}: the state says what is wrong: ${server.seconds.at(-1)?.failureOrNone}`);
    const before = server.seconds.length;
    await waitUntil(() => server.seconds.length >= before + SECONDS_WHILE_FAILING, WAIT_MS);
    const failing = server.seconds.slice(before), fewestTicks = Math.min(...failing.map(({ticks}) => ticks));
    expect(!server.hasEnded && fewestTicks > TICKS_WHILE_FAILING, `${name}: the game runs on (at least ${fewestTicks} ticks in each second)`);
    expect(server.output.includes("IS NOT BEING SAVED"), `${name}: the log says so`);
    log(`${name}: records that wait: ${failing.map(({waitingRecords}) => waitingRecords).join(", ")}`);
}

async function expectIntact(name: string, folder: string, playedUntilMs: number): Promise<void> {
    const next = new ItemWorldServer(folder, ItemWorldMode.Normal, SEED), loaded = await next.loadedReport(), lostMs = playedUntilMs - loaded.savedAtMs;
    await next.kill();
    expect(loaded.differentItems === loaded.expectedItems && loaded.items === loaded.expectedItems, `${name}: every item is there once`);
    expect(lostMs < MOST_LOST_MS, `${name}: ${lostMs} ms were lost`);
}

async function checkFailingDisk(name: string, folder: string, breakDisk: () => void, repairDisk: () => void): Promise<void> {
    const server = new ItemWorldServer(folder, ItemWorldMode.Normal, SEED);
    await server.loadedReport();
    await waitUntil(() => server.saves > 1, WAIT_MS);
    breakDisk();
    try {
        await expectRunsOn(name, server);
    } finally {
        repairDisk();
    }
    expect(await waitUntil(() => server.seconds.at(-1)?.failureOrNone === undefined && server.output.includes("being saved again"), WAIT_MS), `${name}: saving goes on once the disk works again`);
    await expectIntact(name, folder, await server.kill());
    log(server.output.trim());
}

function attached(image: string, disk: string, ...options: readonly string[]): string {
    return run("hdiutil", "attach", image, "-nobrowse", "-mountpoint", disk, ...options).split("\n").find(line => line.includes(disk))!.split(/\s/)[0];
}

async function main(): Promise<void> {
    if (process.platform !== MAC_PLATFORM) {
        skipFile("the small disk is made with hdiutil, which only macOS has");
        return;
    }
    await inTemporaryFolder("jsengine-saved-world-disks-", async parent => {
        const image = join(parent, "small.dmg"), disk = join(parent, "disk");
        mkdirSync(disk);
        run("hdiutil", "create", "-size", DISK_SIZE, "-fs", "HFS+", "-volname", "jsengine-small", image);
        const folder = join(disk, "world");
        let device = attached(image, disk);
        endAfterMinutes(MOST_MINUTES, () => run("hdiutil", "detach", device, "-force"));
        try {
            let filler = "";
            await checkFailingDisk("full disk", folder, () => {
                filler = fillDisk(disk);
            }, () => rmSync(filler));
            const pulled = new ItemWorldServer(folder, ItemWorldMode.Normal, SEED);
            await pulled.loadedReport();
            await waitUntil(() => pulled.saves > 1, WAIT_MS);
            const pullStartedAtMs = Date.now();
            run("hdiutil", "detach", device, "-force");
            const pulledAtMs = Date.now();
            log(`disk that is gone: taking it away took ${pulledAtMs - pullStartedAtMs} ms, and the game went on saving until then`);
            await expectRunsOn("disk that is gone", pulled);
            await pulled.kill();
            device = attached(image, disk);
            await expectIntact("disk that is gone", folder, pulledAtMs);
            run("hdiutil", "detach", device, "-force");
            device = attached(image, disk, "-readonly");
            const refused = new ItemWorldServer(folder, ItemWorldMode.Normal, SEED);
            expect(await refused.exitCodeWithin(WAIT_MS) === REFUSED_EXIT_CODE && refused.output.includes("can't be used"), `read-only disk: the server doesn't start: ${refused.output.trim()}`);
        } finally {
            run("hdiutil", "detach", device, "-force");
        }
    });
    finishTest("saved world disk check");
}

void main();
