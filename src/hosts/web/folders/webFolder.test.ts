import {describe, expect, test} from "../../../engine/testing/harness";
import {FakeDisk, FakeWatching, MemoryKeptFolders} from "./folderTestFixtures";
import {folderProblemText} from "./folderProblems";
import {FolderWatch} from "./folderWatch";
import {WebFolder} from "./webFolder";
import type {FolderRules} from "./webFolder";

const RULES: FolderRules = {isLeftAlone: path => path.split("/").includes(".git"), separateFolderMarker: "project.json", maxEntries: 10};

function bytes(text: string): Uint8Array<ArrayBuffer> {
    return new TextEncoder().encode(text);
}

async function problemOf(work: Promise<unknown>): Promise<string> {
    return await work.then(() => "no problem", (error: Error) => error.name);
}

describe("WebFolder", () => {
    test("lists what belongs to the folder, and only the marker of a separate folder inside it", async () => {
        const disk = new FakeDisk("game", {"project.json": "{}", "a/b.txt": "b", ".git/config": "secret", "a.txt.crswap": "half", "other/project.json": "{}", "other/code.ts": "x"});
        const {files, folders} = await new WebFolder(disk.handle(), RULES).list();
        expect([[...files.keys()].sort(), [...folders].sort()]).toEqual([["a/b.txt", "other/project.json", "project.json"], ["a", "other"]]);
        disk.isThere = false;
        expect(await problemOf(new WebFolder(disk.handle(), RULES).list("a"))).toBe("NotFoundError");
    });

    test("stops at a folder with too many files", async () => {
        const disk = new FakeDisk("home", Object.fromEntries(Array.from({length: 11}, (_, index) => [`${index}.txt`, ""])));
        expect(await problemOf(new WebFolder(disk.handle(), RULES).list())).toBe("FolderTooLargeError");
    });

    test("writes over a file only while it is as it was known", async () => {
        const disk = new FakeDisk("game", {"a.txt": "one"}), folder = new WebFolder(disk.handle(), RULES), known = await folder.read("a.txt");
        disk.put("a.txt", "two");
        expect([await problemOf(folder.write("a.txt", bytes("mine"), known)), await problemOf(folder.write("a.txt", bytes("mine"), null)), await problemOf(folder.remove("a.txt", known)), disk.text("a.txt")]).toEqual(["FolderFileChangedError", "FolderFileChangedError", "FolderFileChangedError", "two"]);
        const again = await folder.read("a.txt");
        disk.beforeClose = () => disk.put("a.txt", "three");
        expect([await problemOf(folder.write("a.txt", bytes("mine"), again)), disk.text("a.txt")]).toEqual(["FolderFileChangedError", "three"]);
        disk.beforeClose = undefined;
        await folder.write("a.txt", bytes("mine"), await folder.read("a.txt"));
        expect(disk.text("a.txt")).toBe("mine");
    });

    test("a write that fails halfway leaves the old file whole, and no new file", async () => {
        for (const stage of ["create", "write", "close"] as const) {
            const disk = new FakeDisk("game", {"a.txt": "old"}), folder = new WebFolder(disk.handle(), RULES), known = await folder.read("a.txt");
            disk.writeFailure = {path: "a.txt", stage, error: new Error("broken")};
            expect(await problemOf(folder.write("a.txt", bytes("new text"), known))).toBe("Error");
            disk.writeFailure = {path: "b.txt", stage, error: new Error("broken")};
            expect(await problemOf(folder.write("b.txt", bytes("new text"), null))).toBe("Error");
            expect(disk.texts()).toEqual({"a.txt": "old"});
        }
    });

    test("changes nothing outside the folder, in what is left alone, through a link or under another spelling", async () => {
        const disk = new FakeDisk("game", {"Notes.txt": "mine", "Scripts/a.ts": "a", ".git/config": "g"}), folder = new WebFolder(disk.handle(), RULES);
        disk.ignoresCase = true;
        disk.links.add("link.txt");
        for (const path of ["../out.txt", "/out.txt", "a/../../out.txt", "a//b", ".git/hooks/post-commit", "C:\\out.txt"]) expect([path, await problemOf(folder.write(path, bytes("x"), null))]).toEqual([path, "FolderPathRefusedError"]);
        expect(await problemOf(folder.write("link.txt", bytes("x"), null))).toBe("NotFoundError");
        expect([await problemOf(folder.write("notes.TXT", bytes("x"), null)), await problemOf(folder.makeFolder("scripts")), await folder.isSpelled("scripts")]).toEqual(["FolderNameTakenError", "FolderNameTakenError", false]);
        expect([disk.touched, disk.text("Notes.txt")]).toEqual([[], "mine"]);
    });

    test("says in plain words what went wrong", () => {
        const text = (name: string) => folderProblemText(Object.assign(new Error("raw"), {name}), "game");
        expect(["NotFoundError", "NotAllowedError", "NoModificationAllowedError", "QuotaExceededError", "AbortError", "InvalidModificationError"].map(text).every(each => !each.includes("raw"))).toBe(true);
        expect(text("Error")).toBe("raw");
    });
});

describe("FolderWatch", () => {
    test("passes on what an observer sees, and looks at everything when the observer is unsure", async () => {
        const watching = new FakeWatching(), seen: unknown[] = [], watch = await FolderWatch.start(new FakeDisk("game").handle(), watching.sources(true), paths => seen.push(paths));
        watching.tell("modified", "a/b.txt");
        watching.tell("moved", "new.txt", "old.txt");
        watching.tell("unknown", "a");
        watching.focus();
        expect([watch.seesChanges, seen]).toEqual([true, [["a/b.txt"], ["new.txt", "old.txt"], undefined]]);
        watching.tell("errored", "");
        watching.focus();
        expect([watch.seesChanges, seen.length]).toEqual([false, 5]);
        watch.close();
        watching.focus();
        expect(seen.length).toBe(5);
    });

    test("looks when the window gets the focus where no observer works", async () => {
        for (const hasObserver of [false, true]) {
            const watching = new FakeWatching(), seen: unknown[] = [];
            watching.refusesToObserve = true;
            const watch = await FolderWatch.start(new FakeDisk("game").handle(), watching.sources(hasObserver), paths => seen.push(paths));
            watching.focus();
            expect([watch.seesChanges, seen]).toEqual([false, [undefined]]);
            watch.close();
        }
    });
});

describe("kept folders", () => {
    test("the same folder is kept once", async () => {
        const kept = new MemoryKeptFolders(), disk = new FakeDisk("game");
        expect([await kept.keep(disk.handle()), await kept.keep(disk.handle()), await kept.keep(new FakeDisk("game").handle())]).toEqual([1, 1, 2]);
    });
});
