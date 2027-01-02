import {describe, expect, test} from "../../engine/testing/harness";
import {nextTask} from "../../engine/testing/promises";
import {FakeProjectWorker} from "./fakeProjectWorker";
import {GameIsolation, ISOLATION_PROBE_URL, probedGameIsolation} from "./gameIsolation";

const NO_ENTITIES = 0;
const SHORT_DEADLINE_MS = 1;

async function isolationAnswering(answer: unknown): Promise<GameIsolation> {
    const worker = new FakeProjectWorker(ISOLATION_PROBE_URL, NO_ENTITIES), probing = probedGameIsolation(() => worker);
    await nextTask();
    worker.send(answer);
    return await probing;
}

describe("probedGameIsolation", () => {
    test("a browser that isolates workers runs games the way their scripts can be loaded there", async () => {
        expect(await isolationAnswering({isolated: true, importsObjectUrls: true})).toBe(GameIsolation.ImportedScripts);
        expect(await isolationAnswering({isolated: true, importsObjectUrls: false})).toBe(GameIsolation.WholeScripts);
    });

    test("a browser that does not isolate them, does not answer or starts no worker has no isolation", async () => {
        expect(await isolationAnswering({isolated: false, importsObjectUrls: true})).toBe(GameIsolation.Missing);
        expect(await probedGameIsolation(() => new FakeProjectWorker(ISOLATION_PROBE_URL, NO_ENTITIES), SHORT_DEADLINE_MS)).toBe(GameIsolation.Missing);
        expect(await probedGameIsolation(() => {
            throw new Error("no workers");
        })).toBe(GameIsolation.Missing);
    });
});
