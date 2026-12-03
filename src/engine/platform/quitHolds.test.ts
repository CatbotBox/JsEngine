import {describe, expect, test} from "../testing/harness";
import {QuitHolds} from "./quitHolds";

const SHORT_TIMEOUT_MS = 20;

function deferred(): {readonly promise: Promise<void>, readonly resolve: () => void} {
    let resolve = (): void => {};
    const promise = new Promise<void>(done => {
        resolve = done;
    });
    return {promise, resolve};
}

describe("QuitHolds", () => {
    test("without holds the quit runs at once", () => {
        const holds = new QuitHolds();
        let quits = 0;
        holds.quitAfterSettling(() => quits++);
        expect(quits).toBe(1);
        expect(holds.settledOrUndefined()).toBeUndefined();
    });

    test("the quit waits for every hold, and a failing hold still lets it quit", async () => {
        const holds = new QuitHolds();
        const pending = deferred();
        holds.hold(() => pending.promise);
        holds.hold(() => Promise.reject(new Error("store gone")));
        const order: string[] = [];
        holds.quitAfterSettling(() => order.push("quit"));
        await Promise.resolve();
        order.push("before settling");
        pending.resolve();
        await holds.settledOrUndefined();
        await new Promise(done => setTimeout(done, 0));
        expect(order).toEqual(["before settling", "quit"]);
    });

    test("a hold that never settles is cut off by the timeout, and a released hold is not waited for", async () => {
        const holds = new QuitHolds();
        const release = holds.hold(() => new Promise(() => {}));
        let quits = 0;
        holds.quitAfterSettling(() => quits++, SHORT_TIMEOUT_MS);
        await new Promise(done => setTimeout(done, SHORT_TIMEOUT_MS * 3));
        expect(quits).toBe(1);
        release();
        expect(holds.settledOrUndefined()).toBeUndefined();
    });
});
