import {describe, expect, test} from "../../engine/testing/harness";
import {isLeftOutOfProjectZips, NO_PROJECT_IN_ZIP, projectFilesInZip, projectZipOf} from "./projectZip";
import type {ZippedFile} from "./projectZip";
import {UNIX_REGULAR_FILE, UNIX_SYMBOLIC_LINK, ZipWriter} from "./zipArchive";
import type {ZipLimits} from "./zipReading";

const MANIFEST = "jsengine.project.json";
const LIMITS: ZipLimits = {maxEntries: 5, maxUnpackedBytes: 5_000, maxFileBytes: 4_000, maxCompressionRatio: 20, ratioCheckedFromBytes: 1_000};
const MODIFIED_MS = Date.UTC(2027, 0, 1);

function bytesOf(text: string): Uint8Array<ArrayBuffer> {
    return new TextEncoder().encode(text);
}

function filesOf(files: Readonly<Record<string, string>>): ZippedFile[] {
    return Object.entries(files).map(([path, text]) => ({path, bytes: bytesOf(text), modifiedMs: MODIFIED_MS}));
}

function rawZip(files: Readonly<Record<string, string>>, mode: number = UNIX_REGULAR_FILE): Uint8Array<ArrayBuffer> {
    const chunks: number[] = [], writer = new ZipWriter(chunk => chunks.push(...chunk), bytes => bytes);
    for (const [path, text] of Object.entries(files)) writer.add({path, bytes: bytesOf(text), modified: new Date(MODIFIED_MS), unixMode: mode});
    writer.finish();
    return new Uint8Array(chunks);
}

async function textsIn(zip: Uint8Array<ArrayBuffer>): Promise<Record<string, string>> {
    return Object.fromEntries(Object.entries(await projectFilesInZip(zip)).map(([path, bytes]) => [path, new TextDecoder().decode(bytes)]));
}

async function problemOf(zip: Uint8Array<ArrayBuffer>, limits?: ZipLimits): Promise<string> {
    return await projectFilesInZip(zip, limits).then(() => "no problem", (error: Error) => error.message);
}

describe("a project as a zip", () => {
    test("comes back as it was, without what every computer makes for itself", async () => {
        const files = {[MANIFEST]: "{}", "scripts/a.ts": "export const a = 1;\n".repeat(50), "empty.txt": "", "übung/ß.json": "[]"};
        const zip = await projectZipOf("my-game", filesOf({...files, "generated/systems.ts": "x", ".jsengine/editor.json": "x", "node_modules/a/index.js": "x", "scripts/.DS_Store": "x"}));
        expect(await textsIn(zip)).toEqual(files);
        for (const path of [".GIT/config", ".Git/hooks/x", "a/.gIt/config", "GIT~1/config", ".git./config", ".git /config", ".git::$INDEX_ALLOCATION/config", ".g\u200Cit/config", "NODE_MODULES/a.js", "__macosx/a", ".JSENGINE/x", "Generated/a.ts", "a/.ds_store", "THUMBS.DB", "Desktop.INI"]) expect([path, isLeftOutOfProjectZips(path)]).toEqual([path, true]);
        expect(["scripts/generated/a.ts", "generated.ts"].map(isLeftOutOfProjectZips)).toEqual([false, false]);
    });

    test("is found at the top of the zip or in its folder, next to what a Mac adds", async () => {
        expect(await textsIn(rawZip({[MANIFEST]: "{}", "a.txt": "a"}))).toEqual({[MANIFEST]: "{}", "a.txt": "a"});
        expect(await textsIn(rawZip({[`Game/${MANIFEST}`]: "{}", "Game/a.txt": "a", "__MACOSX/Game/._a.txt": "x", [`Game/previews/${MANIFEST}`]: "{}"}))).toEqual({[MANIFEST]: "{}", "a.txt": "a", [`previews/${MANIFEST}`]: "{}"});
        expect(await problemOf(rawZip({"a.txt": "a"}))).toBe(NO_PROJECT_IN_ZIP);
        expect(await problemOf(rawZip({[`one/${MANIFEST}`]: "{}", [`two/${MANIFEST}`]: "{}"}))).toBe(NO_PROJECT_IN_ZIP);
    });

    test("is refused when a path leads out of the project", async () => {
        for (const path of ["../evil.ts", "/evil.ts", "a/../../evil.ts", "C:\\evil.ts", "..\\evil.ts"]) expect([path, await problemOf(rawZip({[MANIFEST]: "{}", [path]: "x"}))]).toEqual([path, `${JSON.stringify(path)} in the zip leads out of the project.`]);
    });

    test("brings no folder of a version control program along, however it is written", async () => {
        const files = {[MANIFEST]: "{}", ".GIT/config": "x", ".Git/hooks/pre-commit": "x", "sub/.giT/config": "x", "Git~1/config": "x", ".gitignore": "dist"};
        expect(await textsIn(rawZip(files))).toEqual({[MANIFEST]: "{}", ".gitignore": "dist"});
        expect(await textsIn(await projectZipOf("game", filesOf(files)))).toEqual({[MANIFEST]: "{}", ".gitignore": "dist"});
    });

    test("is refused when a name in it cannot be shown or is too long", async () => {
        for (const path of ["a\nb.txt", "safe\u202Egnp.ts", "a\u2028b"]) expect((await problemOf(rawZip({[MANIFEST]: "{}", [path]: "x"}))).endsWith("in the zip has a line break or another character that cannot be shown in its name.")).toBe(true);
        for (const path of ["a".repeat(256), Array.from({length: 3_000}, () => "d").join("/")]) {
            const problem = await problemOf(rawZip({[MANIFEST]: "{}", [path]: "x"}));
            expect([problem.endsWith("in the zip has too long a name."), problem.length < 200]).toEqual([true, true]);
        }
    });

    test("is refused when it holds a link, a password, or two names some computers cannot tell apart", async () => {
        expect(await problemOf(rawZip({[MANIFEST]: "/etc/passwd"}, UNIX_SYMBOLIC_LINK))).toBe(`${MANIFEST} in the zip is a link. Put the file itself into the zip.`);
        expect(await problemOf(rawZip({[MANIFEST]: "{}", "A.txt": "1", "a.txt": "2"}))).toBe("The zip holds both A.txt and a.txt, which some computers cannot tell apart.");
        const locked = rawZip({[MANIFEST]: "{}"}), directory = locked.findIndex((_, at) => locked[at] === 0x50 && locked[at + 1] === 0x4b && locked[at + 2] === 1 && locked[at + 3] === 2);
        locked[directory + 8] |= 1;
        expect(await problemOf(locked)).toBe("The zip has a password. Make one without a password.");
    });

    test("is refused when it is too big, holds too much or grows suspiciously", async () => {
        const many = Object.fromEntries([MANIFEST, "a", "b", "c", "d", "e"].map(path => [path, "x"]));
        expect(await problemOf(rawZip(many), LIMITS)).toBe("The zip holds 6 files and folders; at most 5 can be imported.");
        expect(await problemOf(rawZip({[MANIFEST]: "{}", a: "x".repeat(4_001)}), LIMITS)).toBe("a in the zip is bigger than 0 MB.");
        expect(await problemOf(rawZip({[MANIFEST]: "{}", a: "x".repeat(2_500), b: "y".repeat(2_500)}), LIMITS)).toBe("The zip unpacks to more than 0 MB, which is too much to import.");
        expect(await problemOf(await projectZipOf("bomb", filesOf({[MANIFEST]: "{}", a: "x".repeat(3_000)})), LIMITS)).toBe("bomb/a in the zip grows suspiciously much when it is unpacked.");
    });

    test("is refused when it is damaged or lies about a size", async () => {
        expect(await problemOf(bytesOf("not a zip at all, only some text"))).toBe("This is not a zip file, or it is damaged.");
        const zip = await projectZipOf("game", filesOf({[MANIFEST]: "{}".repeat(100)})), flipped = zip.slice();
        flipped[58] ^= 0xff;
        expect((await problemOf(flipped)).includes("damaged") || (await problemOf(flipped)).includes("bigger than the zip says")).toBe(true);
        const lying = zip.slice(), directory = lying.findIndex((_, at) => lying[at] === 0x50 && lying[at + 1] === 0x4b && lying[at + 2] === 1 && lying[at + 3] === 2);
        new DataView(lying.buffer).setUint32(directory + 24, 10, true);
        expect(await problemOf(lying)).toBe(`game/${MANIFEST} in the zip is bigger than the zip says.`);
        expect(await problemOf(zip.slice(0, zip.length - 30))).toBe("This is not a zip file, or it is damaged.");
    });
});
