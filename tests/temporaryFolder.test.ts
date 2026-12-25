import {spawnSync} from "child_process";
import {existsSync, mkdirSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {describe, expect, test} from "../src/engine/testing/harness";
import {bunExecutable} from "./support/childServers";
import {inTemporaryFolder} from "./support/temporaryFolder";

const PREFIX = "jsengine-folder-test-";

describe("temporary folders of a run", () => {
    test("go away with it, and so do those a killed run left, but never those of a run still going", async () => {
        const ended = spawnSync(bunExecutable(), ["-e", ""]).pid, left = join(tmpdir(), `${PREFIX}${ended}-left`);
        mkdirSync(left);
        await inTemporaryFolder(PREFIX, async outer => {
            expect(existsSync(left)).toBe(false);
            const inner = await inTemporaryFolder(PREFIX, async folder => folder);
            expect([existsSync(outer), existsSync(inner)]).toEqual([true, false]);
        });
    });
});
