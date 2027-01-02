import {capturedConsole} from "../../engine/testing/consoleCapture";
import {describe, expect, test} from "../../engine/testing/harness";
import type {ProjectWorker} from "./projectWorker";
import {holdsReadableValues, SizeCheckedWorker, TOO_LARGE_MESSAGE} from "./sizeCheckedWorker";

const LONGEST_LIST = 4294967295;
const DOUBLINGS = 40;
const DEPTH = 100_000;

function listOfLength(length: number): unknown[] {
    return Object.assign([], {length});
}

function doubled(times: number): unknown {
    let value: unknown = [];
    for (let step = 0; step < times; step++) value = [value, value];
    return value;
}

describe("a message of a game", () => {
    test("is readable while it holds no more values than it may", () => {
        const answer = {type: "x", result: {entities: [{name: "a", components: ["b", "c"]}]}};
        for (const message of [undefined, null, "text", 5, [], {}, answer, {rgba: new Uint8ClampedArray(64)}]) expect(holdsReadableValues(message)).toBe(true);
        expect([holdsReadableValues([1, 2, 3], 4), holdsReadableValues([1, 2, 3], 3), holdsReadableValues({a: 1, b: {c: 2}}, 3)]).toEqual([true, false, false]);
    });

    test("is too large when a few bytes of it stand for endless reading", () => {
        const itself: {self?: unknown} = {};
        itself.self = itself;
        for (const message of [listOfLength(LONGEST_LIST), {result: {nodes: listOfLength(LONGEST_LIST)}}, doubled(DOUBLINGS), itself]) expect(holdsReadableValues(message)).toBe(false);
    });

    test("may be nested deeply", () => {
        let nested: unknown = 1;
        for (let level = 0; level < DEPTH; level++) nested = [nested];
        expect(holdsReadableValues(nested)).toBe(true);
    });

    test("reaches every listener, or none when it is too large", async () => {
        const inner: ((event: {readonly data: unknown}) => void)[] = [], received: unknown[] = [];
        const worker = new SizeCheckedWorker({postMessage: () => undefined, terminate: () => undefined, addEventListener: (_type: string, listener: never) => inner.push(listener)} as unknown as ProjectWorker);
        for (const name of ["first", "second"]) worker.addEventListener("message", ({data}) => received.push([name, data]));
        const send = (data: unknown): void => {
            const event = {data};
            for (const listener of inner) listener(event);
        };
        const {warnings} = await capturedConsole(() => {
            send(listOfLength(LONGEST_LIST));
            send(listOfLength(LONGEST_LIST));
            send("small");
        });
        expect([received, warnings]).toEqual([[["first", "small"], ["second", "small"]], [TOO_LARGE_MESSAGE]]);
    });
});
