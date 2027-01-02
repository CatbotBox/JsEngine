import {App} from "../core/app";
import {HostCommandReader} from "../hostCommands/hostCommandReader";
import {HostCommands} from "../hostCommands/hostCommands";
import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {hostFilesOf, NO_HOST_FILES} from "./hostFiles";
import {HOST_FILES_CHANNEL_NAME, HOST_FILES_OPCODES, HOST_FILES_REPLY_OPCODES} from "./hostFilesCommands";

describe("HostFiles", () => {
    test("each answer of the host reaches the question it belongs to", async () => {
        const world = new App({platform: new MemoryPlatform()}).createDebugWorld(), commands = world.resources.getOrCreate(HostCommands), files = hostFilesOf(world);
        expect(await files.pick([".zip"]).catch((error: Error) => error.message)).toBe(NO_HOST_FILES);
        const asked: string[] = [];
        commands.player = {play: batch => {
            const reader = new HostCommandReader();
            reader.reset(batch);
            while (reader.next()) asked.push([reader.channel, reader.opcode, reader.field(0), ...Array.from({length: reader.fieldCount - 1}, (_, index) => new TextDecoder().decode(reader.payload(index + 1)))].join(" "));
        }};
        const picking = files.pick([".zip", ".json"]), saving = files.save("game.zip", new TextEncoder().encode("bytes")), keeping = files.keepStorage(), cancelled = files.pick([".zip"]);
        commands.playBack();
        expect(asked).toEqual([`${HOST_FILES_CHANNEL_NAME} ${HOST_FILES_OPCODES.pick} 1 .zip,.json`, `${HOST_FILES_CHANNEL_NAME} ${HOST_FILES_OPCODES.save} 2 game.zip bytes`, `${HOST_FILES_CHANNEL_NAME} ${HOST_FILES_OPCODES.keepStorage} 3`, `${HOST_FILES_CHANNEL_NAME} ${HOST_FILES_OPCODES.pick} 4 .zip`]);
        const reply = (opcode: number, fields: readonly number[], more: object = {}) => commands.receive({channel: HOST_FILES_CHANNEL_NAME, opcode, fields, ...more});
        reply(HOST_FILES_REPLY_OPCODES.storageAnswer, [3, 1]);
        reply(HOST_FILES_REPLY_OPCODES.failed, [2], {textOrNone: "no room"});
        reply(HOST_FILES_REPLY_OPCODES.picked, [1], {textOrNone: "a.zip", bytesOrNone: new Uint8Array([7]).buffer});
        reply(HOST_FILES_REPLY_OPCODES.nothingPicked, [4]);
        expect([await keeping, await saving.catch((error: Error) => error.message), await picking, await cancelled]).toEqual([true, "no room", {name: "a.zip", bytes: new Uint8Array([7])}, undefined]);
        world.stop();
    });
});
