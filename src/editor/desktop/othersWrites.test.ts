import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import type * as Fs from "fs";
import type * as Os from "os";
import type * as Path from "path";
import {KeptOthersWrites, othersWritesFolder, RememberedOthersWrites} from "./othersWrites";
import type {OthersWrite, OthersWrites} from "./othersWrites";

const fs = require("fs") as typeof Fs;
const os = require("os") as typeof Os;
const path = require("path") as typeof Path;

const CONTROLS = "/games/marble/editor/controls.ts";
const PERMISSION_BITS = 0o777;
const OWNER_ONLY_FOLDER = 0o700;
const OWNER_ONLY_FILE = 0o600;
const ANAS: OthersWrite = {absolutePath: CONTROLS, who: "Ana"};
const BENS: OthersWrite = {absolutePath: CONTROLS, who: "Ben"};

let root = "";
let folder = "";

function writesIn(writes: OthersWrites): readonly (OthersWrite | undefined)[] {
    return writes.all().map(({writeOrUnreadable}) => writeOrUnreadable).sort((a, b) => (a?.who ?? "").localeCompare(b?.who ?? ""));
}

beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "jsengine-others-writes-"));
    folder = path.join(root, "state", "others-writes");
});

afterEach(() => fs.rmSync(root, {recursive: true, force: true}));

describe("the notes of what others wrote", () => {
    test("hold one note for each person and file; writing it again makes a new note, so forgetting the one that was read keeps it", () => {
        for (const writes of [new RememberedOthersWrites(), new KeptOthersWrites(folder)]) {
            expect(writes.all()).toEqual([]);
            writes.note(ANAS);
            const [first] = writes.all();
            writes.note(BENS);
            writes.note(ANAS);
            expect([writesIn(writes), writes.all().some(({id}) => id === first.id)]).toEqual([[ANAS, BENS], false]);
            writes.forget([first.id]);
            expect(writesIn(writes)).toEqual([ANAS, BENS]);
            writes.forget(writes.all().map(({id}) => id));
            expect(writes.all()).toEqual([]);
        }
    });

    test("are there for the next server and for one that runs at the same time, in a folder only the user reads", () => {
        const first = new KeptOthersWrites(folder), second = new KeptOthersWrites(folder);
        first.note(ANAS);
        second.note(BENS);
        expect([writesIn(first), writesIn(second), writesIn(new KeptOthersWrites(folder))]).toEqual([[ANAS, BENS], [ANAS, BENS], [ANAS, BENS]]);
        if (process.platform !== "win32") {
            const modes = [folder, ...fs.readdirSync(folder).map(name => path.join(folder, name))].map(each => fs.statSync(each).mode & PERMISSION_BITS);
            expect(modes).toEqual([OWNER_ONLY_FOLDER, OWNER_ONLY_FILE, OWNER_ONLY_FILE]);
        }
        second.forget(second.all().map(({id}) => id));
        expect([first.all(), fs.readdirSync(folder)]).toEqual([[], []]);
    });

    test("a note that cannot be read still counts, a half written one does not", () => {
        const writes = new KeptOthersWrites(folder);
        writes.note(ANAS);
        fs.writeFileSync(path.join(folder, "spoiled.json"), "{");
        fs.writeFileSync(path.join(folder, "strange.json"), JSON.stringify({who: "Ana"}));
        fs.writeFileSync(path.join(folder, "other.json.writing"), "{");
        expect(writesIn(writes)).toEqual([ANAS, undefined, undefined]);
    });

    test("a place that cannot be written or read fails instead of staying silent", () => {
        fs.writeFileSync(path.join(root, "state"), "a file");
        const writes = new KeptOthersWrites(folder);
        const fails = (work: () => unknown): boolean => {
            try {
                work();
                return false;
            } catch {
                return true;
            }
        };
        expect([fails(() => writes.note(ANAS)), fails(() => writes.all())]).toEqual([true, true]);
    });

    test("lie in the user's state folder, which a restart of the computer keeps", () => {
        expect([{XDG_STATE_HOME: "/state"}, {XDG_STATE_HOME: "relative"}, {}].map(environment => othersWritesFolder(environment, "/home/olga"))).toEqual([
            path.join("/state", "jsengine", "others-writes"), path.join("/home/olga", ".local", "state", "jsengine", "others-writes"), path.join("/home/olga", ".local", "state", "jsengine", "others-writes"),
        ]);
    });
});
