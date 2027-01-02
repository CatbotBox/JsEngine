import {describe, expect, test} from "../../engine/testing/harness";
import {runningSystemMemory, RunningSystemReader, RunningSystemWriter} from "./runningSystem";

function nameOf(key: string): string {
    return `${key}System`;
}

describe("the shared mark of the system a game is running", () => {
    test("the reader sees the running system without any further message, and none between systems", () => {
        const reader = new RunningSystemReader(), posted: unknown[] = [];
        const writer = new RunningSystemWriter<string>(runningSystemMemory(), message => posted.push(message));
        expect(reader.nameOrNone).toBeUndefined();
        const names: (string | undefined)[] = [];
        for (const key of ["Move", "Draw", "Move"]) {
            writer.running(key, nameOf);
            for (const message of posted.splice(0)) expect(reader.receive(message)).toBe(true);
            names.push(reader.nameOrNone);
        }
        writer.noneRunning();
        expect([names, reader.nameOrNone]).toEqual([["MoveSystem", "DrawSystem", "MoveSystem"], undefined]);
    });

    test("each system is named once, before it is marked as running", () => {
        const reader = new RunningSystemReader(), namesWhenPosted: (string | undefined)[] = [];
        const writer = new RunningSystemWriter<string>(runningSystemMemory(), message => {
            reader.receive(message);
            namesWhenPosted.push(reader.nameOrNone);
        });
        for (const key of ["Move", "Move", "Draw", "Move"]) writer.running(key, nameOf);
        expect([namesWhenPosted, reader.nameOrNone]).toEqual([[undefined, "MoveSystem"], "MoveSystem"]);
    });

    test("a mark without shared memory of its size is left alone", () => {
        const reader = new RunningSystemReader(), posted: unknown[] = [];
        new RunningSystemWriter<string>(runningSystemMemory(), message => posted.push(message)).running("Move", nameOf);
        const mark = posted[0] as object;
        for (const wrong of [{memory: {}}, {memory: 1e9}, {memory: new ArrayBuffer(4)}, {memory: new SharedArrayBuffer(0)}, {name: 5}]) expect(reader.receive({...mark, ...wrong})).toBe(false);
        expect([reader.nameOrNone, reader.receive(mark)]).toEqual([undefined, true]);
    });

    test("other messages are left alone", () => {
        const reader = new RunningSystemReader();
        expect([null, "text", {type: "frame"}, {}].map(data => reader.receive(data))).toEqual([false, false, false, false]);
    });
});
