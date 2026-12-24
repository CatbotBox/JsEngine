import {chmodSync, mkdirSync, mkdtempSync, rmSync, statSync, symlinkSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {isOwnerKeyValue} from "../../editor/desktop";
import {PRIVATE_FILE_MODE, PRIVATE_FOLDER_MODE} from "../userStateFolder";
import {keptOwnerKey, OWNER_KEY_FILE} from "./keptOwnerKey";

const PERMISSION_BITS = 0o777;
const OPEN_TO_OTHERS = 0o755;
const HAS_PERMISSIONS = process.platform !== "win32";

let base = "";
let folder = "";

function permissionsOf(path: string): number {
    return statSync(path).mode & PERMISSION_BITS;
}

beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), "jsengine-kept-key-"));
    folder = join(base, "owner");
});

afterEach(() => rmSync(base, {recursive: true, force: true}));

describe("the owner's key of the web editor", () => {
    test("is the same after the server was started again, in a file only its owner reads", () => {
        const first = keptOwnerKey(folder), again = keptOwnerKey(folder);
        expect([isOwnerKeyValue(first.value), again.value]).toEqual([true, first.value]);
        if (HAS_PERMISSIONS) expect([permissionsOf(folder), permissionsOf(join(folder, OWNER_KEY_FILE))]).toEqual([PRIVATE_FOLDER_MODE, PRIVATE_FILE_MODE]);
    });

    test("is made anew when the file holds no key, never an empty one", () => {
        mkdirSync(folder);
        for (const broken of ["", "short", "a key with blanks in it, as long as a real key"]) {
            writeFileSync(join(folder, OWNER_KEY_FILE), broken);
            const {value} = keptOwnerKey(folder);
            expect([isOwnerKeyValue(value), value === broken]).toEqual([true, false]);
        }
    });

    test("is kept in no folder that others can enter or that only looks like its own", () => {
        if (!HAS_PERMISSIONS) return;
        mkdirSync(folder);
        chmodSync(folder, OPEN_TO_OTHERS);
        keptOwnerKey(folder);
        expect(permissionsOf(folder)).toBe(PRIVATE_FOLDER_MODE);
        const linked = join(base, "linked");
        symlinkSync(folder, linked);
        expect(() => keptOwnerKey(linked)).toThrow(`${linked} is not a folder of your own; remove it and start again`);
    });
});
