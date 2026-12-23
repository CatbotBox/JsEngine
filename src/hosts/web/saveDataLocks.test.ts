import {describe, expect, test} from "../../engine/testing/harness";
import {failureOf} from "../../engine/testing/promises";
import {SaveDataLocks} from "./saveDataLocks";
import type {NamedLocks} from "./saveDataLocks";

const PREFIX = "Swarm/";

class LocksFake implements NamedLocks {
    public readonly held = new Set<string>();

    public async request(name: string, _options: {readonly ifAvailable: true}, callback: (lockOrNull: unknown) => Promise<void> | undefined): Promise<void> {
        if (this.held.has(name)) return callback(null);
        this.held.add(name);
        await callback({name});
        this.held.delete(name);
    }
}

describe("SaveDataLocks", () => {
    test("one page holds a key until it releases it", async () => {
        const locks = new LocksFake(), first = new SaveDataLocks(locks, PREFIX), second = new SaveDataLocks(locks, PREFIX);
        expect([await first.hold("a"), await first.hold("a"), await second.hold("a"), await second.hold("b")]).toEqual([true, true, false, true]);
        expect([...locks.held]).toEqual(["Swarm/a", "Swarm/b"]);
        first.release("a");
        await Promise.resolve();
        await Promise.resolve();
        expect(await second.hold("a")).toBe(true);
    });

    test("without locks every key is granted, and a refusing browser is reported", async () => {
        expect(await new SaveDataLocks(undefined, PREFIX).hold("a")).toBe(true);
        const refusing: NamedLocks = {request: () => Promise.reject(new Error("no locks for this page"))};
        expect(await failureOf(new SaveDataLocks(refusing, PREFIX).hold("a"))).toBe("no locks for this page");
    });
});
