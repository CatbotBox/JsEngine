import {beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {
    captureFileTree,
    FileChangedError,
    FileContentsCommand,
    FileExistenceCommand,
    FileMoveCommand,
    FileRestoreConflictError,
    MissingFileError,
    newFileSnapshot,
    newFolderSnapshot,
    ObservedProjectFiles,
    relocatedSnapshot,
    restoreFileTree,
    topmostPaths,
    treeSizeBytes,
    writeFileForUndo,
} from "./fileUndo";
import {projectFileVersionOf} from "../project/projectFileVersions";
import {MemoryProjectTree} from "./memoryProjectTree";
import {EntityRefs, UndoStack} from "./undoStack";
import type {EditorRequester} from "./undoStack";

const NO_WORLD = {} as EditorRequester;

let files: MemoryProjectTree;
let stack: UndoStack;

beforeEach(async () => {
    files = new MemoryProjectTree();
    stack = new UndoStack({client: NO_WORLD, refs: new EntityRefs(), files});
    await files.write("art/a.png", "A");
    await files.write("art/sub/b.png", "B");
    await files.makeDirectory("art/empty");
    await files.write("scenes/main.scene.json", "{}");
    files.log.length = 0;
});

describe("file tree snapshots", () => {
    test("a capture holds every folder and file under the path, parents first", async () => {
        const snapshot = await captureFileTree(files, "art");
        expect(snapshot.path).toBe("art");
        expect(snapshot.directories).toEqual(["art", "art/empty", "art/sub"]);
        expect(snapshot.files.map(file => file.path)).toEqual(["art/a.png", "art/sub/b.png"]);
    });

    test("capturing a missing path fails and the project root cannot be captured", async () => {
        let missing: unknown;
        try {
            await captureFileTree(files, "nope");
        } catch (error) {
            missing = error;
        }
        expect(missing).toBeInstanceOf(MissingFileError);
        let root: unknown;
        try {
            await captureFileTree(files, "");
        } catch (error) {
            root = error;
        }
        expect(root).toBeInstanceOf(Error);
    });

    test("a capture relocated and restored copies the tree, empty folders included", async () => {
        await restoreFileTree(files, relocatedSnapshot(await captureFileTree(files, "art"), "art 1"));
        expect(files.text("art 1/a.png")).toBe("A");
        expect(files.text("art 1/sub/b.png")).toBe("B");
        expect(files.directories.has("art 1/empty")).toBe(true);
        expect(files.text("art/a.png")).toBe("A");
    });

    test("restoring over an existing path is refused before anything is written", async () => {
        let failure: unknown;
        try {
            await restoreFileTree(files, newFileSnapshot("art/a.png", "other"));
        } catch (error) {
            failure = error;
        }
        expect(failure).toBeInstanceOf(FileRestoreConflictError);
        expect(files.log).toEqual([]);
        expect(files.text("art/a.png")).toBe("A");
    });

    test("tree sizes add the files under a path and topmost paths drop paths inside others", async () => {
        const entries = await files.list();
        expect(treeSizeBytes(entries, "art")).toBe(2);
        expect(treeSizeBytes(entries, "art/sub")).toBe(1);
        expect(topmostPaths(["art/sub/b.png", "art", "scenes/main.scene.json", "art", "", "art 2"])).toEqual(["art", "scenes/main.scene.json", "art 2"]);
    });
});

describe("file operation undo", () => {
    test("a move undoes back to where it came from, in reverse order, and redoes", async () => {
        await files.rename("art/a.png", "scenes/a.png");
        await files.rename("art/sub", "scenes/sub");
        stack.push(new FileMoveCommand("Move 2 items", [{from: "art/a.png", to: "scenes/a.png"}, {from: "art/sub", to: "scenes/sub"}]));
        files.log.length = 0;
        expect(await stack.undo()).toBe(true);
        expect(files.log).toEqual(["rename scenes/sub art/sub", "rename scenes/a.png art/a.png"]);
        expect(files.text("art/a.png")).toBe("A");
        expect(files.text("art/sub/b.png")).toBe("B");
        await stack.redo();
        expect(files.text("scenes/a.png")).toBe("A");
        expect(files.text("scenes/sub/b.png")).toBe("B");
        expect(files.files.has("art/a.png")).toBe(false);
    });

    test("undoing a delete restores the folder with its contents, and redo deletes it again", async () => {
        const snapshot = await captureFileTree(files, "art");
        await files.remove("art");
        stack.push(new FileExistenceCommand("Delete art", [snapshot], false));
        expect(files.text("art/a.png")).toBeUndefined();
        await stack.undo();
        expect(files.text("art/a.png")).toBe("A");
        expect(files.text("art/sub/b.png")).toBe("B");
        expect(files.directories.has("art/empty")).toBe(true);
        await stack.redo();
        expect(files.text("art/a.png")).toBeUndefined();
        expect(files.directories.has("art")).toBe(false);
    });

    test("undoing a creation removes the file, and redo brings back the contents it had when undone", async () => {
        await files.write("prefabs/enemy.prefab.json", "first");
        stack.push(new FileExistenceCommand("Create Prefab", [newFileSnapshot("prefabs/enemy.prefab.json", "first")], true));
        await files.write("prefabs/enemy.prefab.json", "edited");
        await stack.undo();
        expect(files.text("prefabs/enemy.prefab.json")).toBeUndefined();
        await stack.redo();
        expect(files.text("prefabs/enemy.prefab.json")).toBe("edited");
    });

    test("an empty folder's creation undoes and redoes", async () => {
        await files.makeDirectory("levels");
        stack.push(new FileExistenceCommand("Create Folder", [newFolderSnapshot("levels")], true));
        await stack.undo();
        expect(files.directories.has("levels")).toBe(false);
        await stack.redo();
        expect(files.directories.has("levels")).toBe(true);
    });

    test("undo fails with a reason, and overwrites nothing, when the restored path was taken in the meantime", async () => {
        const snapshot = await captureFileTree(files, "art/a.png");
        await files.remove("art/a.png");
        stack.push(new FileExistenceCommand("Delete a.png", [snapshot], false));
        await files.write("art/a.png", "replacement");
        let failure: unknown;
        try {
            await stack.undo();
        } catch (error) {
            failure = error;
        }
        expect(failure).toBeInstanceOf(FileRestoreConflictError);
        expect(files.text("art/a.png")).toBe("replacement");
    });

    test("a contents change undoes to the old bytes and redoes to the new ones", async () => {
        const encode = (text: string): Uint8Array => new TextEncoder().encode(text);
        await files.write("scenes/main.scene.json", "{\"edited\": true}");
        stack.push(new FileContentsCommand("Edit main", "scenes/main.scene.json", encode("{}"), encode("{\"edited\": true}")));
        await stack.undo();
        expect(files.text("scenes/main.scene.json")).toBe("{}");
        await stack.redo();
        expect(files.text("scenes/main.scene.json")).toBe("{\"edited\": true}");
    });

    test("a contents change refuses to undo over a file changed or removed since, and writes nothing", async () => {
        const encode = (text: string): Uint8Array => new TextEncoder().encode(text);
        const failureOf = async (): Promise<unknown> => {
            try {
                await stack.undo();
            } catch (error) {
                return error;
            }
            return undefined;
        };
        await files.write("art/a.png", "A2");
        stack.push(new FileContentsCommand("Edit a", "art/a.png", encode("A"), encode("A2")));
        await files.write("art/a.png", "outside");
        files.log.length = 0;
        expect(await failureOf()).toBeInstanceOf(FileChangedError);
        expect(files.log).toEqual([]);
        expect(files.text("art/a.png")).toBe("outside");
        stack.push(new FileContentsCommand("Edit b", "art/sub/b.png", encode("B"), encode("B2")));
        await files.remove("art/sub/b.png");
        expect(await failureOf()).toBeInstanceOf(MissingFileError);
        expect(files.text("art/sub/b.png")).toBeUndefined();
    });
});

describe("undoable file writes", () => {
    test("overwriting a file undoes to its previous contents and redoes to the written ones", async () => {
        stack.push(await writeFileForUndo(files, "Edit a.png", "art/a.png", "edited"));
        expect(files.text("art/a.png")).toBe("edited");
        await stack.undo();
        expect(files.text("art/a.png")).toBe("A");
        await stack.redo();
        expect(files.text("art/a.png")).toBe("edited");
        expect(files.log).toEqual(["write art/a.png", "write art/a.png", "write art/a.png"]);
    });

    test("writing a new file undoes by removing it and redoes by writing it again", async () => {
        stack.push(await writeFileForUndo(files, "Create c.png", "./art/c.png", "C"));
        expect(files.text("art/c.png")).toBe("C");
        await stack.undo();
        expect(files.files.has("art/c.png")).toBe(false);
        await stack.redo();
        expect(files.text("art/c.png")).toBe("C");
    });
});

describe("observed project files", () => {
    test("moves, removals and every change reach the observer with normalized paths", async () => {
        const seen: string[] = [];
        const observed = new ObservedProjectFiles(() => files, {
            moved: (from, to) => seen.push(`moved ${from} ${to}`),
            removed: path => seen.push(`removed ${path}`),
            written: (path, version) => seen.push(`written ${path} ${version}`),
            changed: () => seen.push("changed"),
        });
        await observed.rename("./art/a.png", "art\\c.png");
        await observed.remove("art/sub");
        await observed.write("./x.txt", "x");
        await observed.makeDirectory("y");
        const writtenVersion = await projectFileVersionOf("x");
        expect(seen).toEqual(["moved art/a.png art/c.png", "changed", "removed art/sub", "changed", `written x.txt ${writtenVersion}`, "changed", "changed"]);
    });
});
