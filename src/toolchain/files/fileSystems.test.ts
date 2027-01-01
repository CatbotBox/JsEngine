import {mkdtempSync, rmSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {describe, expect, test} from "../../engine/testing/harness";
import {DISK_FILE_SYSTEM} from "./diskFileSystem";
import {MemoryFileSystem} from "./memoryFileSystem";
import {textOrNone} from "./toolchainFileSystem";
import type {ToolchainFileSystem} from "./toolchainFileSystem";

const MEMORY_ROOT = "/project";

function withEachFileSystem(body: (fileSystem: ToolchainFileSystem, root: string) => void): void {
    body(new MemoryFileSystem(), MEMORY_ROOT);
    const folder = mkdtempSync(join(tmpdir(), "jsengine-files-"));
    try {
        body(DISK_FILE_SYSTEM, folder);
    } finally {
        rmSync(folder, {recursive: true, force: true});
    }
}

describe("toolchain file systems", () => {
    test("memory and disk answer alike for files and folders", () => withEachFileSystem((fileSystem, root) => {
        const file = join(root, "scripts", "a.ts");
        expect(textOrNone(fileSystem, file)).toBe(undefined);
        fileSystem.writeText(file, "one");
        expect(fileSystem.readText(file)).toBe("one");
        expect([fileSystem.isFile(file), fileSystem.isFolder(file), fileSystem.isFolder(join(root, "scripts")), fileSystem.isFile(join(root, "scripts"))]).toEqual([true, false, true, false]);
        expect(fileSystem.entriesOf(root).map(entry => [entry.name, entry.isFile(), entry.isDirectory(), entry.isSymbolicLink()])).toEqual([["scripts", false, true, false]]);
        expect(textOrNone(fileSystem, join(root, "scripts"))).toBe(undefined);
        const stamp = fileSystem.stampOf(file);
        expect(fileSystem.stampOf(file)).toBe(stamp);
        fileSystem.writeText(file, "another");
        expect(fileSystem.stampOf(file) === stamp).toBe(false);
        fileSystem.remove(file);
        expect([fileSystem.exists(file), fileSystem.stampOf(file)]).toEqual([false, undefined]);
        expect(fileSystem.entriesOf(join(root, "scripts"))).toEqual([]);
        expect(() => fileSystem.readText(file)).toThrow("ENOENT");
        expect(() => fileSystem.entriesOf(join(root, "missing"))).toThrow("ENOENT");
        expect(() => fileSystem.realPathOf(file)).toThrow("ENOENT");
    }));

    test("memory keeps bytes, follows links and removes a folder with what it holds", () => {
        const fileSystem = new MemoryFileSystem();
        fileSystem.write("/engine/core/index.ts", new TextEncoder().encode("bytes"));
        fileSystem.link("/project/node_modules/engine", "/engine");
        expect(fileSystem.readText("/project/node_modules/engine/core/index.ts")).toBe("bytes");
        expect(fileSystem.realPathOf("/project/node_modules/engine/core")).toBe("/engine/core");
        expect(fileSystem.entriesOf("/project/node_modules").map(entry => entry.isSymbolicLink())).toEqual([true]);
        fileSystem.remove("/project");
        expect([fileSystem.exists("/project"), fileSystem.exists("/project/node_modules/engine"), fileSystem.exists("/engine/core/index.ts")]).toEqual([false, false, true]);
    });
});
