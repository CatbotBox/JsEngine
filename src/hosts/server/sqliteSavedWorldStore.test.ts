import {chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {Dice} from "../../engine/testing/dice";
import {failureOf} from "../../engine/testing/promises";
import {isSavedWorldGone} from "../../engine/savedWorlds";
import type {RecordChange, StoredWorld} from "../../engine/savedWorlds";
import {SAVING_NEEDS_BUN} from "./savingNeedsBun";
import {SqliteSavedWorldStore} from "./sqliteSavedWorldStore";
import {sqliteWorldFile} from "./sqliteWorldFile";

const IS_BUN = process.versions.bun !== undefined;
const MINE = {game: "mine", version: 1};
const FLIPS = 300;
const FLIP_SEED = 7;
const ALL_BITS = 0xff;
const STORE_FORMAT_LAST_BYTE = 63;
const APPLICATION_LAST_BYTE = 71;
const RECORDS = 300;
const FLIP_TEST_TIMEOUT_MS = 60_000;
const READ_ONLY_FOLDER_MODE = 0o500;
const PRIVATE_FOLDER_MODE = 0o700;

let folder: string, file: string, backups: string;

function record(key: string, text: string | undefined): RecordChange {
    return {collection: "players", key, textOrNoneWhenRemoved: text};
}

function manyRecords(): RecordChange[] {
    return Array.from({length: RECORDS}, (_, index) => record(`p${index}`, JSON.stringify({x: index, name: `player number ${index}`})));
}

async function saved(...changes: RecordChange[]): Promise<void> {
    const store = new SqliteSavedWorldStore(folder);
    await store.load(MINE);
    await store.save({version: 1, changes});
    await store.close();
}

async function loadedAndClosed(identity = MINE): Promise<StoredWorld> {
    const store = new SqliteSavedWorldStore(folder);
    try {
        return await store.load(identity);
    } finally {
        await store.close();
    }
}

async function refusalLeavingFile(identity = MINE): Promise<string> {
    const before = readFileSync(file), refusal = await failureOf(loadedAndClosed(identity));
    expect(readFileSync(file).equals(before)).toBe(true);
    return refusal;
}

function changedByte(offset: number, change: (byte: number) => number): void {
    const bytes = readFileSync(file);
    bytes[offset] = change(bytes[offset]);
    writeFileSync(file, bytes);
}

beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "jsengine-saved-world-"));
    file = join(folder, "world.sqlite");
    backups = join(folder, "backups");
});

afterEach(() => rmSync(folder, {recursive: true, force: true}));

if (!IS_BUN) {
    describe("SqliteSavedWorldStore on node", () => {
        test("says that saving isn't available", async () => {
            expect(await failureOf(new SqliteSavedWorldStore(folder).load(MINE))).toBe(SAVING_NEEDS_BUN);
            expect(readdirSync(folder)).toEqual([]);
        });
    });
} else {
    describe("SqliteSavedWorldStore", () => {
        test("keeps, replaces and removes records, and leaves one file behind when it closes", async () => {
            await saved(record("mia", "1"), record("tom", "2"));
            await saved(record("mia", "3"), record("tom", undefined));
            expect(await loadedAndClosed()).toEqual({version: 1, records: [{collection: "players", key: "mia", text: "3"}]});
            expect(readdirSync(folder).sort()).toEqual(["backups", "world.sqlite"]);
        });

        test("a batch with a mistake in it changes nothing", async () => {
            await saved(record("mia", "1"));
            const store = new SqliteSavedWorldStore(folder);
            await store.load(MINE);
            const wrong = {collection: "players", key: null, textOrNoneWhenRemoved: "5"} as unknown as RecordChange;
            expect((await failureOf(store.save({version: 1, changes: [record("mia", "4"), wrong]}))).includes("NOT NULL")).toBe(true);
            await store.save({version: 1, changes: [record("tom", "2")]});
            await store.close();
            expect((await loadedAndClosed()).records.map(({key, text}) => key + text)).toEqual(["mia1", "tom2"]);
        });

        test("a second server on the same folder is refused, and the first goes on", async () => {
            const first = new SqliteSavedWorldStore(folder);
            await first.load(MINE);
            expect((await failureOf(new SqliteSavedWorldStore(folder).load(MINE))).includes("another server is using it")).toBe(true);
            await first.save({version: 1, changes: [record("mia", "1")]});
            expect((await failureOf(new SqliteSavedWorldStore(folder).load(MINE))).includes("another server is using it")).toBe(true);
            await first.close();
            expect((await loadedAndClosed()).records.length).toBe(1);
        });

        test("another game, a newer game, a newer JsEngine and another program's database are refused untouched", async () => {
            await saved(record("mia", "1"));
            expect((await refusalLeavingFile({game: "other", version: 1})).includes(`a world of the game "mine"`)).toBe(true);
            const intact = readFileSync(file);
            changedByte(STORE_FORMAT_LAST_BYTE, () => 9);
            expect((await refusalLeavingFile()).includes("written by a newer JsEngine (its format is 9")).toBe(true);
            writeFileSync(file, intact);
            changedByte(APPLICATION_LAST_BYTE, byte => byte ^ ALL_BITS);
            expect((await refusalLeavingFile()).includes("a database of another program")).toBe(true);
            writeFileSync(file, intact);
            const store = new SqliteSavedWorldStore(folder);
            await store.load(MINE);
            await store.save({version: 2, changes: []});
            await store.close();
            expect((await refusalLeavingFile()).includes("saved by a newer version of the game")).toBe(true);
        });

        test("an empty, cut off or foreign file is refused untouched", async () => {
            await saved(...manyRecords());
            const intact = readFileSync(file);
            for (const bytes of [Buffer.alloc(0), Buffer.from("not a database"), intact.subarray(0, intact.length / 2), intact.subarray(0, 50)]) {
                writeFileSync(file, bytes);
                expect((await refusalLeavingFile()).replace(/ \(.*/, "")).toBe("the file is damaged");
            }
        });

        test("whatever byte is wrong, the file is refused or its records are all right", async () => {
            await saved(...manyRecords());
            const intact = readFileSync(file), dice = new Dice(FLIP_SEED), untouched = sqliteWorldFile(folder, require), all = ((): StoredWorld => {
                untouched.inspect();
                return untouched.open(MINE);
            })();
            let refused = 0;
            untouched.close();
            rmSync(folder, {recursive: true});
            for (let flip = 0; flip < FLIPS; flip++) {
                mkdirSync(folder);
                writeFileSync(file, intact);
                changedByte(dice.below(intact.length), byte => byte ^ 1 << dice.below(8));
                const world = sqliteWorldFile(folder, require);
                try {
                    const identity = world.inspect();
                    expect(identity).toEqual(MINE);
                    expect(world.open(MINE)).toEqual(all);
                } catch (error) {
                    if (!/damaged|another program|newer JsEngine|restored backup/.test(String(error))) throw error;
                    refused++;
                } finally {
                    world.close();
                }
                rmSync(folder, {recursive: true});
            }
            expect(refused).toBeGreaterThan(FLIPS / 2);
        }, FLIP_TEST_TIMEOUT_MS);

        test("the first save of a day makes a backup that can be restored", async () => {
            await saved(record("mia", "1"));
            const [backup] = readdirSync(backups);
            expect(/^world-\d{4}-\d{2}-\d{2}\.sqlite$/.test(backup)).toBe(true);
            await saved(record("mia", "2"));
            expect(readdirSync(backups)).toEqual([backup]);
            renameSync(file, join(folder, "old.sqlite"));
            expect((await failureOf(loadedAndClosed())).includes("has backups of it")).toBe(true);
            expect(existsSync(file)).toBe(false);
            copyFileSync(join(backups, backup), file);
            writeFileSync(`${file}-wal`, "left over");
            expect((await refusalLeavingFile()).includes("still belongs to the old world")).toBe(true);
            rmSync(`${file}-wal`);
            expect((await loadedAndClosed()).records[0].text).toBe("1");
            await saved(record("mia", "3"));
            expect((await loadedAndClosed()).records[0].text).toBe("3");
        });

        test("seven backups are kept, and only files of this store are deleted", async () => {
            await saved(record("mia", "1"));
            const [today] = readdirSync(backups), days = Array.from({length: 9}, (_, index) => `world-2020-01-0${index + 1}.sqlite`);
            for (const day of days) copyFileSync(join(backups, today), join(backups, day));
            rmSync(join(backups, today));
            const others = ["notes.txt", "my-world-2020-01-01.sqlite", "world-2020-01-01.sqlite.old", "world-2019-01-01.sqlite"];
            for (const other of others) writeFileSync(join(backups, other), "x".repeat(200));
            mkdirSync(join(backups, "world-2018-01-01.sqlite"));
            await saved(record("mia", "2"));
            expect(readdirSync(backups).sort()).toEqual([...others, "world-2018-01-01.sqlite", ...days.slice(3), today].sort());
        });

        test("before the version of the data changes, the old data is backed up", async () => {
            await saved(record("mia", "1"));
            const store = new SqliteSavedWorldStore(folder);
            await store.load({game: "mine", version: 2});
            await store.save({version: 2, changes: [record("mia", "2")]});
            await store.close();
            const backup = readdirSync(backups).find(name => name.startsWith("world-before-version-2-"))!;
            expect((await loadedAndClosed({game: "mine", version: 2})).records[0].text).toBe("2");
            copyFileSync(join(backups, backup), file);
            expect(await loadedAndClosed()).toEqual({version: 1, records: [{collection: "players", key: "mia", text: "1"}]});
        });

        test("a backup that fails is a problem of its own, and the world is still saved", async () => {
            const store = new SqliteSavedWorldStore(folder);
            await store.load(MINE);
            writeFileSync(backups, "in the way");
            await store.save({version: 1, changes: [record("mia", "1")]});
            expect(store.problemOrNone?.startsWith("Today's backup of")).toBe(true);
            await store.close();
            expect((await loadedAndClosed()).records.length).toBe(1);
        });

        test("a world whose file is gone is written again once the whole world is there, and another file in its place is left alone", async () => {
            const store = new SqliteSavedWorldStore(folder), all = [record("mia", "2"), record("tom", "1")];
            await store.load(MINE);
            await store.save({version: 1, changes: [record("mia", "1"), record("tom", "1")]});
            rmSync(folder, {recursive: true});
            const gone = await store.save({version: 1, changes: [record("mia", "2")]}).catch((error: unknown) => error);
            expect([isSavedWorldGone(gone), existsSync(file)]).toEqual([true, false]);
            await store.save({version: 1, changes: all, isWholeWorld: true});
            await store.save({version: 1, changes: [record("ann", "3")]});
            renameSync(file, join(folder, "moved.sqlite"));
            writeFileSync(file, "something else");
            expect((await failureOf(store.save({version: 1, changes: [record("mia", "4")]}))).includes("somebody put another file in its place")).toBe(true);
            expect(readFileSync(file, "utf8")).toBe("something else");
            rmSync(file);
            expect(isSavedWorldGone(await store.save({version: 1, changes: []}).catch((error: unknown) => error))).toBe(true);
            await store.save({version: 1, changes: all, isWholeWorld: true});
            await store.close();
            expect((await loadedAndClosed()).records.map(({key, text}) => key + text)).toEqual(["mia2", "tom1"]);
        });

        test("a folder that can't be written to is refused at the start", async () => {
            chmodSync(folder, READ_ONLY_FOLDER_MODE);
            const refusal = await failureOf(loadedAndClosed());
            chmodSync(folder, PRIVATE_FOLDER_MODE);
            expect(refusal === "(no error)" && process.getuid?.() !== 0).toBe(false);
        });
    });
}
