import {spawn} from "child_process";
import type {ChildProcess} from "child_process";
import {join} from "path";
import {afterEach, describe, expect, test} from "../src/engine/testing/harness";
import {bunExecutable, isRunning} from "./support/childServers";
import {sleep, waitUntil} from "./support/waiting";

const MODULE = join(__dirname, "..", "src", "toolchain", "launch", "killWithThisProcess.ts");
const HAS_ORPHAN_KILLER = process.platform === "linux" || process.platform === "darwin";
const BUSY_MS = 60_000;
const STAYS_MS = 500;
const WAIT_MS = 10_000;
const TEST_DEADLINE_MS = 30_000;
const PROCESS_LINE = /^(\d+)\n/;
const BUSY_CHILD = ["--no-orphans", "-e", `Bun.sleepSync(${BUSY_MS})`];
const PARENT = `
    import {killWithThisProcess} from ${JSON.stringify(MODULE)};
    const child = Bun.spawn([process.execPath, ...${JSON.stringify(BUSY_CHILD)}], {stdio: ["ignore", "ignore", "ignore"]});
    killWithThisProcess(child.pid, child.exited);
    setInterval(() => Bun.gc(true), 20);
    console.log(child.pid);
`;

describe("a busy child process", () => {
    let parent: ChildProcess, childOrNone: number | undefined;

    afterEach(() => {
        parent.kill("SIGKILL");
        if (childOrNone !== undefined && isRunning(childOrNone)) process.kill(childOrNone, "SIGKILL");
        childOrNone = undefined;
    });

    if (HAS_ORPHAN_KILLER) test("runs as long as its parent and ends when that is killed", async () => {
        let output = "";
        parent = spawn(bunExecutable(), ["-e", PARENT], {stdio: ["ignore", "pipe", "inherit"]});
        parent.stdout!.on("data", (bytes: Buffer) => output += bytes.toString());
        await waitUntil(() => PROCESS_LINE.test(output), WAIT_MS);
        const child = childOrNone = Number(PROCESS_LINE.exec(output)![1]);
        await sleep(STAYS_MS);
        expect(isRunning(child)).toBe(true);
        parent.kill("SIGKILL");
        expect(await waitUntil(() => !isRunning(child), WAIT_MS)).toBe(true);
    }, TEST_DEADLINE_MS);
});
