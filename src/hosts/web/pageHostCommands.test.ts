import {describe, expect, test} from "../../engine/testing/harness";
import {World} from "../../engine/core/world";
import {HostCommands} from "../../engine/hostCommands/hostCommands";
import {MemoryFileSource, MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {installPageHostCommands} from "./pageHostCommands";
import {PageConnection} from "./worldWorkerPlatform";
import type {WorldWorkerScope} from "./worldWorkerPlatform";
import type {PageToWorldMessage, WorldToPageMessage} from "./worldWorkerProtocol";

const AUDIO = "audio";
const PLAY = 2;
const VOICE = 7;
const PAYLOAD_BYTES = 3;

interface Posted {
    readonly message: WorldToPageMessage;
    readonly transfer: readonly ArrayBuffer[];
}

class FakeScope implements WorldWorkerScope {
    public readonly sent: Posted[] = [];
    private readonly listeners: ((event: {readonly data: unknown}) => void)[] = [];

    public postMessage(message: WorldToPageMessage, transfer: ArrayBuffer[] = []): void {
        this.sent.push({message, transfer});
    }

    public addEventListener(_type: "message", listener: (event: {readonly data: unknown}) => void): void {
        this.listeners.push(listener);
    }

    public send(message: PageToWorldMessage): void {
        for (const listener of [...this.listeners]) listener({data: message});
    }
}

async function openPage(scope: FakeScope): Promise<PageConnection> {
    const opening = PageConnection.open(scope, new MemoryFileSource());
    scope.send({type: "init", surface: {kind: "cells", columns: 10, rows: 5}});
    return await opening;
}

describe("installPageHostCommands", () => {
    test("posts each played batch to the page as a copy, transferring the records and payloads", async () => {
        const scope = new FakeScope(), page = await openPage(scope);
        const world = new World({platform: new MemoryPlatform()});
        installPageHostCommands(world, page);
        const commands = world.resources.getOrCreate(HostCommands);
        const audio = commands.channel(AUDIO), payload = new ArrayBuffer(PAYLOAD_BYTES);
        commands.beginRecord(audio, PLAY);
        commands.pushField(VOICE);
        commands.pushPayload(payload);
        commands.playBack();
        commands.playBack();
        expect(scope.sent.length).toBe(1);
        const {message, transfer} = scope.sent[0];
        if (message.type !== "hostCommands") throw new Error(`posted ${message.type}`);
        expect(message.channels).toEqual([AUDIO]);
        expect([...message.records]).toEqual([0, PLAY, 2, VOICE, 0]);
        expect(message.payloads.length).toBe(1);
        expect(message.payloads[0]).toBe(payload);
        expect(transfer).toEqual([message.records.buffer as ArrayBuffer, payload]);
        commands.beginRecord(audio, PLAY);
        commands.playBack();
        expect([...message.records]).toEqual([0, PLAY, 2, VOICE, 0]);
    });
});
