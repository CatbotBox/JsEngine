import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {MemoryHostCommandPlayer} from "../testing/memoryHostCommandPlayer";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {createSystems} from "../core/createSystems";
import {consoleOverride} from "../debugging/consoleOverride";
import {originalConsole} from "../debugging/originalConsole";
import {System} from "../core/system";
import {World} from "../core/world";
import {HostCommandReader} from "./hostCommandReader";
import {HOST_COMMAND_SYSTEMS, HostCommandPlaybackGroup} from "./hostCommandPlaybackGroup";
import {HOST_COMMAND_HEADER_LENGTH} from "./hostCommandBatch";
import {HostCommands} from "./hostCommands";
import type {HostCommandBatch} from "./hostCommandBatch";

const AUDIO = "audio";
const RUMBLE = "rumble";
const PLAY = 2;
const STOP = 4;
const MOTOR = 7;
const MANY_RECORDS = 500;
const FIELDS_PER_RECORD = 3;

interface ReadRecord {
    readonly channel: string;
    readonly channelIndex: number;
    readonly opcode: number;
    readonly fields: number[];
}

function readAll(batch: HostCommandBatch): ReadRecord[] {
    const reader = new HostCommandReader(), records: ReadRecord[] = [];
    reader.reset(batch);
    while (reader.next()) {
        const fields: number[] = [];
        for (let i = 0; i < reader.fieldCount; i++) fields.push(reader.field(i));
        records.push({channel: reader.channel, channelIndex: reader.channelIndex, opcode: reader.opcode, fields});
    }
    return records;
}

function ignore(): void {
}

function withWarnings(run: (warnings: string[]) => void): void {
    const warnings: string[] = [], methods: Record<string, (...args: unknown[]) => void> = {};
    for (const key in originalConsole) methods[key] = ignore;
    methods.warn = (...args: unknown[]) => warnings.push(args.map(String).join(" "));
    const recorder = methods as unknown as Console;
    consoleOverride.removeConsoleEventListener(originalConsole);
    consoleOverride.addConsoleEventListener(recorder);
    try {
        run(warnings);
    } finally {
        consoleOverride.removeConsoleEventListener(recorder);
        consoleOverride.addConsoleEventListener(originalConsole);
    }
}

class Recorder extends System {
    override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public onUpdate(): void {
        const commands = this.world.resources.getOrCreate(HostCommands);
        commands.beginRecord(commands.channel(AUDIO), PLAY);
    }
}

describe("HostCommands", () => {
    test("a channel name keeps its index, and each new name gets the next one", () => {
        const commands = new HostCommands();
        expect([commands.channel(AUDIO), commands.channel(RUMBLE), commands.channel(AUDIO)]).toEqual([0, 1, 0]);
    });

    test("records, fields and payloads come back through the reader in order", () => {
        const commands = new HostCommands(), player = new MemoryHostCommandPlayer();
        commands.player = player;
        const audio = commands.channel(AUDIO), rumble = commands.channel(RUMBLE);
        const bytes = new Uint8Array([1, 2, 3]).buffer;
        commands.beginRecord(audio, PLAY);
        commands.pushField(4);
        commands.pushPayload(bytes);
        commands.pushField(0.5);
        commands.beginRecord(rumble, MOTOR);
        commands.beginRecord(audio, STOP);
        commands.pushField(4);
        commands.playBack();
        const batch = player.batches[0];
        expect(readAll(batch)).toEqual([
            {channel: AUDIO, channelIndex: audio, opcode: PLAY, fields: [4, 0, 0.5]},
            {channel: RUMBLE, channelIndex: rumble, opcode: MOTOR, fields: []},
            {channel: AUDIO, channelIndex: audio, opcode: STOP, fields: [4]},
        ]);
        const reader = new HostCommandReader();
        reader.reset(batch);
        reader.next();
        expect([...new Uint8Array(reader.payload(1))]).toEqual([1, 2, 3]);
        expect(() => reader.field(FIELDS_PER_RECORD)).toThrow("3 fields");
    });

    test("the records grow past their first capacity and keep every value", () => {
        const commands = new HostCommands(), player = new MemoryHostCommandPlayer();
        commands.player = player;
        const audio = commands.channel(AUDIO);
        for (let i = 0; i < MANY_RECORDS; i++) {
            commands.beginRecord(audio, PLAY);
            for (let field = 0; field < FIELDS_PER_RECORD; field++) commands.pushField(i * FIELDS_PER_RECORD + field);
        }
        commands.playBack();
        const records = readAll(player.batches[0]);
        expect(records.length).toBe(MANY_RECORDS);
        expect(records.every((record, i) => record.fields.every((value, field) => value === i * FIELDS_PER_RECORD + field))).toBe(true);
        expect(player.batches[0].records.length).toBe(MANY_RECORDS * (HOST_COMMAND_HEADER_LENGTH + FIELDS_PER_RECORD));
    });

    test("playBack clears the records and payloads", () => {
        const commands = new HostCommands(), player = new MemoryHostCommandPlayer();
        commands.player = player;
        commands.beginRecord(commands.channel(AUDIO), PLAY);
        commands.pushPayload(new ArrayBuffer(2));
        commands.playBack();
        commands.beginRecord(commands.channel(AUDIO), STOP);
        commands.playBack();
        expect(player.batches.map(batch => [readAll(batch).map(record => record.opcode), batch.payloads.length])).toEqual([[[PLAY], 1], [[STOP], 0]]);
    });

    test("playing back nothing calls no player", () => {
        const commands = new HostCommands(), player = new MemoryHostCommandPlayer();
        commands.player = player;
        commands.playBack();
        expect(player.batchCount).toBe(0);
    });

    test("without a player it warns once per channel and drops the records", () => {
        withWarnings(warnings => {
            const commands = new HostCommands();
            const audio = commands.channel(AUDIO), rumble = commands.channel(RUMBLE);
            commands.beginRecord(audio, PLAY);
            commands.beginRecord(audio, STOP);
            commands.playBack();
            commands.beginRecord(audio, PLAY);
            commands.beginRecord(rumble, MOTOR);
            commands.playBack();
            const player = new MemoryHostCommandPlayer();
            commands.player = player;
            commands.playBack();
            expect(warnings).toEqual([
                `This host has no player for "audio" host commands; they are dropped`,
                `This host has no player for "rumble" host commands; they are dropped`,
            ]);
            expect(player.batchCount).toBe(0);
        });
    });
});

describe("HostCommandPlaybackGroup", () => {
    test("plays the recorded commands once per step, and not at all when nothing was recorded", () => {
        const world = new World({platform: new MemoryPlatform()}), player = new MemoryHostCommandPlayer();
        createSystems(world, HOST_COMMAND_SYSTEMS);
        world.resources.getOrCreate(HostCommands).player = player;
        world.step();
        expect(player.batchCount).toBe(0);
        world.getOrCreateSystem(Recorder);
        world.step();
        world.step();
        expect([player.batchCount, player.played.length]).toEqual([2, 2]);
        expect(world.tryGetSystem(HostCommandPlaybackGroup)).toBeDefined();
    });
});
