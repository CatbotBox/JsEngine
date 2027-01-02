import {App} from "../../engine/core/app";
import {HostCommandReader} from "../../engine/hostCommands/hostCommandReader";
import {HostCommands} from "../../engine/hostCommands/hostCommands";
import {HOST_FOLDERS_CHANNEL_NAME, hostFoldersOf} from "../../engine/hostFolders";
import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {FakeDisk, MemoryKeptFolders} from "./folders/folderTestFixtures";
import {folderAnswer} from "./hostFoldersPageFeature";
import type {FolderPicker} from "./hostFoldersPageFeature";

function foldersOn(pickerOrNone: FolderPicker | undefined) {
    const world = new App({platform: new MemoryPlatform()}).createDebugWorld(), commands = world.resources.getOrCreate(HostCommands), kept = new MemoryKeptFolders();
    commands.player = {play: batch => {
        const reader = new HostCommandReader();
        reader.reset(batch);
        while (reader.next()) void folderAnswer(reader, {pickerOrNone, kept}).then(answer => commands.receive({...answer!, channel: HOST_FOLDERS_CHANNEL_NAME}));
    }};
    const folders = hostFoldersOf(world);
    const asked = async <Result>(question: Promise<Result>): Promise<Result> => {
        commands.playBack();
        return await question;
    };
    return {folders, asked, stop: () => world.stop()};
}

describe("the page's answers about folders", () => {
    test("a picked folder is remembered by number, and its handle never reaches the one who asked", async () => {
        const disk = new FakeDisk("game"), {folders, asked, stop} = foldersOn(async () => disk.handle());
        expect([await asked(folders.offered()), await asked(folders.pick()), await asked(folders.pick())]).toEqual([true, {id: 1, name: "game"}, {id: 1, name: "game"}]);
        disk.access = "prompt";
        expect([await asked(folders.allow(1)), disk.access]).toEqual([true, "granted"]);
        disk.access = "prompt";
        disk.answerToQuestion = "denied";
        expect(await asked(folders.allow(1))).toBe(false);
        expect((await asked(folders.allow(7)).catch((error: Error) => error.message))).toBe("this browser does not remember the folder any more; open it again");
        stop();
    });

    test("closing the picker picks nothing, and a browser without one offers none", async () => {
        const cancelled = foldersOn(() => Promise.reject(Object.assign(new Error("closed"), {name: "AbortError"}))), without = foldersOn(undefined);
        expect([await cancelled.asked(cancelled.folders.pick()), await without.asked(without.folders.offered())]).toEqual([undefined, false]);
        cancelled.stop();
        without.stop();
    });
});
