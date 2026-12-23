import {chmodSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync} from "fs";
import {readFile} from "fs/promises";
import {tmpdir} from "os";
import {join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {ABANDONED_SAVE_AGE_MS, isUnfinishedSave, removeAbandonedSaves, saveFile} from "./savedFiles";

const SCENE = "main.scene.json";
const OLD_TEXT = "{\"entities\": []}\n";
const NEW_TEXT = "{\"entities\": [{}]}\n";
const LARGE_SCENE_ENTITIES = 60_000;
const SAVES_WHILE_READING = 12;
const PERMISSION_BITS = 0o777;
const OWNER_AND_GROUP_WRITE = 0o664;
const READ_ONLY = 0o444;
const HAS_POSIX_PERMISSIONS = process.platform !== "win32";
const ABANDONED_SAVE = ".jsengine-0123456789abcdef.saving";
const RECENT_SAVE = ".jsengine-fedcba9876543210.saving";
const NOT_OUR_SAVES: readonly string[] = [".jsengine-0123456789abcdef.saving.txt", ".jsengine-0123.saving", "jsengine-0123456789abcdef.saving", "notes.saving"];
const CAPITALS_SAVE = ".jsengine-0123456789ABCDEF.saving";
const MS_PER_SECOND = 1000;
const ONE_MINUTE_MS = 60_000;
const DISK_FULL = "ENOSPC: no space left on device";

let folder = "";

const scenePath = () => join(folder, SCENE);

function largeSceneText(revision: number): string {
    return JSON.stringify({revision, entities: Array.from({length: LARGE_SCENE_ENTITIES}, (_, index) => ({name: `entity ${index}`, components: {LocalPosition: {x: index, y: revision}}}))});
}

function endingHalfWay(text: string): Uint8Array {
    async function* chunks(): AsyncGenerator<Uint8Array> {
        yield new TextEncoder().encode(text.slice(0, text.length / 2));
        throw new Error(DISK_FULL);
    }
    return chunks() as unknown as Uint8Array;
}

async function failureOf(save: Promise<void>): Promise<unknown> {
    return await save.then(() => undefined, error => error);
}

beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "jsengine-saves-"));
    writeFileSync(scenePath(), OLD_TEXT);
});

afterEach(() => rmSync(folder, {recursive: true, force: true}));

describe("saving a project file", () => {
    test("someone reading a large scene again and again while it is saved always gets a whole one", async () => {
        const texts = [largeSceneText(0), largeSceneText(1)];
        await saveFile(scenePath(), texts[0]);
        let saving = true;
        const saves = (async () => {
            for (let save = 1; save <= SAVES_WHILE_READING; save++) await saveFile(scenePath(), texts[save % texts.length]);
            saving = false;
        })();
        let reads = 0;
        let partialReads = 0;
        while (saving) {
            const read = await readFile(scenePath(), "utf8");
            reads++;
            if (!texts.includes(read)) partialReads++;
        }
        await saves;
        expect(reads).toBeGreaterThan(1);
        expect(partialReads).toBe(0);
        expect(readdirSync(folder)).toEqual([SCENE]);
    });

    test("a save that fails half way leaves the old contents and nothing else", async () => {
        const failure = await failureOf(saveFile(scenePath(), endingHalfWay(NEW_TEXT)));
        expect((failure as Error).message).toBe(DISK_FULL);
        expect(readFileSync(scenePath(), "utf8")).toBe(OLD_TEXT);
        expect(readdirSync(folder)).toEqual([SCENE]);
    });

    test("a save over a folder fails and leaves the folder", async () => {
        mkdirSync(join(folder, "scenes"));
        expect(await failureOf(saveFile(join(folder, "scenes"), NEW_TEXT))).toBeInstanceOf(Error);
        expect(readdirSync(folder).sort()).toEqual([SCENE, "scenes"].sort());
        expect(statSync(join(folder, "scenes")).isDirectory()).toBe(true);
    });

    test("a new file is created with the given text", async () => {
        await saveFile(join(folder, "new.scene.json"), NEW_TEXT);
        expect(readFileSync(join(folder, "new.scene.json"), "utf8")).toBe(NEW_TEXT);
    });

    if (HAS_POSIX_PERMISSIONS) {
        test("the file keeps its permissions", async () => {
            chmodSync(scenePath(), OWNER_AND_GROUP_WRITE);
            await saveFile(scenePath(), NEW_TEXT);
            expect(statSync(scenePath()).mode & PERMISSION_BITS).toBe(OWNER_AND_GROUP_WRITE);
        });

        test("a read-only file is not replaced", async () => {
            chmodSync(scenePath(), READ_ONLY);
            expect(await failureOf(saveFile(scenePath(), NEW_TEXT))).toBeInstanceOf(Error);
            expect(readFileSync(scenePath(), "utf8")).toBe(OLD_TEXT);
        });

        test("a save through a link changes the linked file and keeps the link", async () => {
            mkdirSync(join(folder, "shared"));
            const linked = join(folder, "shared", SCENE);
            const link = join(folder, "linked.scene.json");
            writeFileSync(linked, OLD_TEXT);
            symlinkSync(linked, link);
            await saveFile(link, NEW_TEXT);
            expect(lstatSync(link).isSymbolicLink()).toBe(true);
            expect(readFileSync(linked, "utf8")).toBe(NEW_TEXT);
            expect(readdirSync(join(folder, "shared"))).toEqual([SCENE]);
        });
    }

    test("the temporary file is recognised by its name, and a project file is not mistaken for one", async () => {
        const seen: string[] = [];
        async function* chunks(): AsyncGenerator<Uint8Array> {
            seen.push(...readdirSync(folder));
            yield new TextEncoder().encode(NEW_TEXT);
        }
        await saveFile(scenePath(), chunks() as unknown as Uint8Array);
        expect(seen.filter(name => !isUnfinishedSave(name))).toEqual([SCENE]);
        expect(seen.length).toBe(2);
        expect(isUnfinishedSave(join("scenes", SCENE))).toBe(false);
    });

    test("only saves abandoned more than a day ago are removed, by their exact name, in every folder but the ones no save goes to", async () => {
        const nowMs = Date.now();
        const write = (name: string, ageMs: number, ...folders: string[]) => {
            mkdirSync(join(folder, ...folders), {recursive: true});
            writeFileSync(join(folder, ...folders, name), NEW_TEXT);
            const seconds = (nowMs - ageMs) / MS_PER_SECOND;
            utimesSync(join(folder, ...folders, name), seconds, seconds);
        };
        const longAgoMs = ABANDONED_SAVE_AGE_MS + ONE_MINUTE_MS;
        for (const folders of [[], ["scenes", "caves"], [".jsengine"], ["node_modules"]]) write(ABANDONED_SAVE, longAgoMs, ...folders);
        write(RECENT_SAVE, ABANDONED_SAVE_AGE_MS - ONE_MINUTE_MS);
        for (const name of NOT_OUR_SAVES) write(name, longAgoMs);
        mkdirSync(join(folder, "scenes", ABANDONED_SAVE));
        await removeAbandonedSaves(folder, nowMs);
        expect(readdirSync(folder).sort()).toEqual([SCENE, "scenes", ".jsengine", "node_modules", RECENT_SAVE, ...NOT_OUR_SAVES].sort());
        expect([["scenes"], ["scenes", "caves"], [".jsengine"], ["node_modules"]].map(folders => readdirSync(join(folder, ...folders)).sort())).toEqual([[ABANDONED_SAVE, "caves"], [], [], [ABANDONED_SAVE]]);
        expect([...NOT_OUR_SAVES, CAPITALS_SAVE].filter(isUnfinishedSave)).toEqual([]);
    });
});
