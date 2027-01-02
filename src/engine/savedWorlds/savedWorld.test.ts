import {capturedConsole} from "../testing/consoleCapture";
import {describe, expect, test} from "../testing/harness";
import {DROPPED, HandClock, PLAYERS, savedWorldOn, ScriptedStore} from "./savedWorldTestRig";

const CLOSE_LIMIT_MS = 300;
const NO_BAG = new Map<string, number>();

describe("SavedWorld", () => {
    test("a followed record is saved when it changed, and what was saved is there in the next world", async () => {
        const store = new ScriptedStore(), clock = new HandClock(), saved = await savedWorldOn(store, clock), mia = {x: -1.5, bag: new Map([["ore", 2]])};
        saved.follow(PLAYERS, "mia", () => mia);
        await clock.pass(3);
        expect(store.batches.length).toBe(1);
        mia.x = 4;
        await clock.pass(1);
        expect(store.batches.length).toBe(2);
        const next = await savedWorldOn(store, new HandClock());
        expect(next.get(PLAYERS, "mia")).toEqual({x: 4, bag: new Map([["ore", 2]])});
        expect(next.keys(PLAYERS)).toEqual(["mia"]);
        expect(next.has(PLAYERS, "tom")).toBe(false);
    });

    test("an item that goes from a bag to the ground is in one batch with both", async () => {
        const store = new ScriptedStore(), clock = new HandClock(), saved = await savedWorldOn(store, clock), bag = new Map([["ore", 1]]);
        saved.follow(PLAYERS, "mia", () => ({x: 0, bag}));
        await clock.pass(1);
        bag.delete("ore");
        saved.set(DROPPED, "ore-1", {x: 0});
        await clock.pass(1);
        expect(store.batches[1].changes.map(({collection}) => collection).sort()).toEqual(["dropped", "players"]);
    });

    test("released records keep their last value, and removed ones are gone", async () => {
        const store = new ScriptedStore(), clock = new HandClock(), saved = await savedWorldOn(store, clock), mia = {x: 1, bag: NO_BAG};
        saved.follow(PLAYERS, "mia", () => mia);
        saved.set(DROPPED, "ore-1", {x: 1});
        await clock.pass(1);
        mia.x = 2;
        saved.release(PLAYERS, "mia");
        mia.x = 3;
        saved.remove(DROPPED, "ore-1");
        await clock.pass(1);
        const next = await savedWorldOn(store, new HandClock());
        expect(next.get(PLAYERS, "mia")?.x).toBe(2);
        expect(next.keys(DROPPED)).toEqual([]);
    });

    test("a record that appears and is gone again before the save never reaches the store", async () => {
        const store = new ScriptedStore(), clock = new HandClock(), saved = await savedWorldOn(store, clock);
        saved.set(DROPPED, "ore-1", {x: 1});
        saved.remove(DROPPED, "ore-1");
        await clock.pass(1);
        expect(store.batches).toEqual([]);
    });

    test("while the store fails the changes wait as one batch, the log says so once a minute, and nothing piles up", async () => {
        const store = new ScriptedStore(), clock = new HandClock(), saved = await savedWorldOn(store, clock);
        saved.set(DROPPED, "ore-0", {x: 0});
        await clock.pass(1);
        store.failureOrNone = "the disk is full";
        const {errors} = await capturedConsole(async () => {
            for (let round = 1; round <= 50; round++) {
                saved.remove(DROPPED, `ore-${round - 1}`);
                saved.set(DROPPED, `ore-${round}`, {x: round});
                await clock.pass(1);
            }
        });
        expect(errors.length).toBe(1);
        expect(errors[0].includes("IS NOT BEING SAVED: the disk is full")).toBe(true);
        expect(saved.status.failureOrNone).toBe("the disk is full");
        expect(saved.status.waitingRecords).toBe(2);
        expect(store.batches.length).toBeLessThan(10);
        store.failureOrNone = undefined;
        const {logs} = await capturedConsole(() => clock.pass(15));
        expect(logs).toEqual([`The world of "mine" is being saved again; nothing was lost.`]);
        expect(saved.status.failureOrNone).toBeUndefined();
        expect((await savedWorldOn(store, new HandClock())).keys(DROPPED)).toEqual(["ore-50"]);
    });

    test("a slow store gets one batch at a time, and what changes meanwhile goes into the next", async () => {
        const store = new ScriptedStore(), clock = new HandClock(), saved = await savedWorldOn(store, clock);
        store.hold();
        saved.set(DROPPED, "ore-1", {x: 1});
        const {errors} = await capturedConsole(async () => {
            await clock.pass(1);
            saved.remove(DROPPED, "ore-1");
            saved.set(DROPPED, "ore-2", {x: 2});
            await clock.pass(8);
        });
        expect(store.batches.length).toBe(1);
        expect(errors.length).toBe(1);
        expect(errors[0].includes("memory hasn't answered for 5 s")).toBe(true);
        store.letGo();
        await capturedConsole(() => clock.pass(2));
        expect(store.batches.length).toBe(2);
        expect((await savedWorldOn(store, new HandClock())).keys(DROPPED)).toEqual(["ore-2"]);
    });

    test("a value that couldn't be loaded again is refused where it is set, and holds the whole batch back when it is followed", async () => {
        const store = new ScriptedStore(), clock = new HandClock(), saved = await savedWorldOn(store, clock), mia = {x: NaN, bag: NO_BAG};
        expect(() => saved.set(DROPPED, "ore-1", {x: Infinity})).toThrow(`dropped "ore-1" can't be saved, because it couldn't be loaded again: dropped "ore-1".x is not a number`);
        expect(() => saved.set(DROPPED, "two words", {x: 1})).toThrow("can't be a key");
        saved.set(DROPPED, "ore-1", {x: 1});
        saved.follow(PLAYERS, "mia", () => mia);
        const {errors} = await capturedConsole(() => clock.pass(1));
        expect(errors.length).toBe(1);
        expect(store.batches).toEqual([]);
        mia.x = 1;
        await capturedConsole(() => clock.pass(1));
        expect(store.batches[0].changes.length).toBe(2);
    });

    test("when the store has lost the world, all of it is sent again at once", async () => {
        const store = new ScriptedStore(), clock = new HandClock(), saved = await savedWorldOn(store, clock);
        saved.set(DROPPED, "ore-1", {x: 1});
        saved.set(DROPPED, "ore-2", {x: 2});
        await clock.pass(1);
        store.isGoneOnce = true;
        saved.remove(DROPPED, "ore-1");
        saved.set(DROPPED, "ore-3", {x: 3});
        const {errors} = await capturedConsole(() => clock.pass(1));
        expect(errors).toEqual([`THE SAVED WORLD OF "mine" IS GONE: deleted. It is written again from memory.`]);
        expect(store.batches.slice(1).map(({isWholeWorld, changes}) => [isWholeWorld, changes.map(({key}) => key).sort()])).toEqual([[false, ["ore-1", "ore-3"]], [true, ["ore-2", "ore-3"]]]);
        saved.set(DROPPED, "ore-4", {x: 4});
        await clock.pass(1);
        expect(store.batches.at(-1)!.isWholeWorld).toBe(false);
    });

    test("closing saves the last changes, and later ones are ignored", async () => {
        const store = new ScriptedStore(), clock = new HandClock(), saved = await savedWorldOn(store, clock);
        saved.set(DROPPED, "ore-1", {x: 1});
        const closing = saved.close(CLOSE_LIMIT_MS);
        saved.remove(DROPPED, "ore-1");
        expect((await closing).waitingRecords).toBe(0);
        expect(clock.isTicking).toBe(false);
        expect((await savedWorldOn(store, new HandClock())).keys(DROPPED)).toEqual(["ore-1"]);
    });

    test("closing with a store that never answers ends in time and says what is missing", async () => {
        const store = new ScriptedStore(), clock = new HandClock(), saved = await savedWorldOn(store, {...clock, now: () => performance.now()} as HandClock);
        store.hold();
        saved.set(DROPPED, "ore-1", {x: 1});
        const startedMs = performance.now();
        expect((await saved.close(CLOSE_LIMIT_MS)).waitingRecords).toBe(1);
        expect(performance.now() - startedMs).toBeLessThan(CLOSE_LIMIT_MS * 4);
    });

    test("an abandoned world saves nothing more", async () => {
        const store = new ScriptedStore(), clock = new HandClock(), saved = await savedWorldOn(store, clock);
        saved.set(DROPPED, "ore-1", {x: 1});
        saved.abandon();
        await clock.pass(2);
        await saved.saveNow();
        expect(store.batches).toEqual([]);
    });
});
