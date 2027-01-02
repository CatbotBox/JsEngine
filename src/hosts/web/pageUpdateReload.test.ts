import {describe, expect, test} from "../../engine/testing/harness";
import type {NoticeStorage} from "./gpuDeviceLostReload";
import {reloadOnceForUpdate, takeStartAgain} from "./pageUpdateReload";

function memoryStorage(keeps = true): NoticeStorage {
    const values = new Map<string, string>();
    return {getItem: key => values.get(key) ?? null, setItem: (key, value) => void (keeps && values.set(key, value)), removeItem: key => void values.delete(key)};
}

describe("a page that is older than the game", () => {
    test("reloads once for each version, and then starts by itself once", () => {
        const storage = memoryStorage();
        let reloads = 0;
        const location = {reload: () => void reloads++};
        expect([reloadOnceForUpdate("b", location, storage), reloadOnceForUpdate("b", location, storage), reloads]).toEqual([true, false, 1]);
        expect([takeStartAgain(storage), takeStartAgain(storage)]).toEqual([true, false]);
        expect([reloadOnceForUpdate("c", location, storage), reloads]).toEqual([true, 2]);
    });

    test("doesn't reload where it can't remember that it did", () => {
        const location = {reload: () => {
            throw new Error("reloaded");
        }};
        expect([reloadOnceForUpdate("b", location, undefined), reloadOnceForUpdate("b", location, memoryStorage(false)), takeStartAgain(undefined)]).toEqual([false, false, false]);
    });
});
