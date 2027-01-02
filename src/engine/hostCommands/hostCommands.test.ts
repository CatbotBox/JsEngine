import {describe, expect, test} from "../testing/harness";
import {consoleMessagesDuring} from "../testing/consoleCapture";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {MemoryHostCommandPlayer} from "../testing/memoryHostCommandPlayer";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {createSystems} from "../core/createSystems";
import {System} from "../core/system";
import {World} from "../core/world";
import {MAX_HOST_COMMAND_CHANNELS} from "./hostCommandBatch";
import type {HostCommandBatch} from "./hostCommandBatch";
import {HostCommandReader} from "./hostCommandReader";
import {HOST_COMMAND_SYSTEMS} from "./hostCommandPlaybackGroup";
import {HostCommands} from "./hostCommands";

const AUDIO = "audio";
const RUMBLE = "rumble";
const PLAY = 2;
const STOP = 4;
const MOTOR = 7;
const MANY_RECORDS = 500;

function recorded(): {readonly commands: HostCommands, readonly player: MemoryHostCommandPlayer} {
    const commands = new HostCommands(), player = new MemoryHostCommandPlayer();
    commands.player = player;
    return {commands, player};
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
    test("records, fields and payloads reach the player in order, and the next playback holds only what came after", () => {
        const {commands, player} = recorded();
        const audio = commands.channel(AUDIO), rumble = commands.channel(RUMBLE);
        expect(commands.channel(AUDIO)).toBe(audio);
        const bytes = new Uint8Array([1, 2, 3]).buffer;
        commands.beginRecord(audio, PLAY);
        commands.pushField(4);
        commands.pushPayload(bytes);
        commands.pushField(0.5);
        commands.beginRecord(rumble, MOTOR);
        commands.playBack();
        commands.beginRecord(audio, STOP);
        commands.pushField(4);
        commands.playBack();
        commands.playBack();
        expect(player.played).toEqual([
            {channel: AUDIO, opcode: PLAY, fields: [4, 0, 0.5], payloads: [bytes]},
            {channel: RUMBLE, opcode: MOTOR, fields: [], payloads: [bytes]},
            {channel: AUDIO, opcode: STOP, fields: [4], payloads: []},
        ]);
        expect(player.batchCount).toBe(2);
    });

    test("the reader gives a record's channel and payload, and refuses a field it does not have", () => {
        const {commands, player} = recorded();
        commands.channel(RUMBLE);
        const audio = commands.channel(AUDIO);
        commands.beginRecord(audio, PLAY);
        commands.pushPayload(new Uint8Array([1, 2, 3]).buffer);
        commands.playBack();
        const reader = new HostCommandReader();
        reader.reset(player.batches[0]);
        reader.next();
        expect([reader.channelIndex, reader.channel]).toEqual([audio, AUDIO]);
        expect([...new Uint8Array(reader.payload(0))]).toEqual([1, 2, 3]);
        expect(() => reader.field(1)).toThrow("1 fields");
    });

    test("a batch whose numbers don't fit it is refused whole, and the reader goes on with the next one", () => {
        const payload = new ArrayBuffer(1), good = {channels: [AUDIO], records: Float64Array.of(0, STOP, 1, 4), payloads: [payload]}, reader = new HostCommandReader();
        const records = [[0, STOP, -3], [0, STOP, -1], [0, STOP, 0.5, 1], [0, STOP, NaN], [0, STOP, Infinity], [0, STOP, 2, 4], [0, STOP, 1e300], [0, STOP], [0], [1, STOP, 0], [-1, STOP, 0], [0.5, STOP, 0], [NaN, STOP, 0], [0, STOP, 1, 4, 0, STOP, -3]];
        const lengths: unknown[] = [Object.assign([], {length: 4294967295}), Array.from({length: MAX_HOST_COMMAND_CHANNELS + 1}, () => AUDIO), [AUDIO, 7], [{}]], payloads: unknown[] = [Object.assign([], {length: 4294967295}), [{byteLength: -1}], ["bytes"], [new Uint8Array(1)]];
        const refused = [...records.map(each => ({...good, records: Float64Array.from(each)})), ...lengths.map(channels => ({...good, channels})), ...payloads.map(each => ({...good, payloads: each}))] as HostCommandBatch[];
        for (const batch of refused) {
            expect(() => reader.reset(batch)).toThrow("A batch of host commands is refused");
            expect(reader.next()).toBe(false);
        }
        reader.reset(good);
        expect([reader.next(), reader.field(0), reader.next()]).toEqual([true, 4, false]);
        for (const index of [-1, 0.5, 1, NaN, 1e300]) {
            reader.reset({...good, records: Float64Array.of(0, STOP, 1, index)});
            reader.next();
            expect(() => reader.payload(0)).toThrow("names no payload of this batch");
        }
    });

    test("the records grow past their first capacity and keep every value", () => {
        const {commands, player} = recorded();
        const audio = commands.channel(AUDIO), rows = Array.from({length: MANY_RECORDS}, (_, i) => [i, i + 0.5, -i]);
        for (const fields of rows) {
            commands.beginRecord(audio, PLAY);
            for (const field of fields) commands.pushField(field);
        }
        commands.playBack();
        expect(player.played.map(record => record.fields)).toEqual(rows);
    });

    test("without a player it warns once per channel and drops the records", () => {
        const commands = new HostCommands(), player = new MemoryHostCommandPlayer();
        const audio = commands.channel(AUDIO), rumble = commands.channel(RUMBLE);
        const warnings = consoleMessagesDuring("warn", () => {
            commands.beginRecord(audio, PLAY);
            commands.beginRecord(audio, STOP);
            commands.playBack();
            commands.beginRecord(audio, PLAY);
            commands.beginRecord(rumble, MOTOR);
            commands.playBack();
        });
        commands.player = player;
        commands.playBack();
        expect(warnings).toEqual([
            `This host has no player for "audio" host commands; they are dropped`,
            `This host has no player for "rumble" host commands; they are dropped`,
        ]);
        expect(player.batchCount).toBe(0);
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
    });
});
