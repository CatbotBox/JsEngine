import {mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {LeaderboardBest} from "../../engine/leaderboards";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {capturedConsole} from "../../engine/testing/consoleCapture";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {LEADERBOARDS_PATH, writeBuiltFile, writeBuiltGame, writeBuiltGameWithoutBoards} from "../testing/builtGame";
import type {DeclaredGroups} from "../testing/builtGame";
import {DeclaredBoards} from "./declaredBoards";

const GAME = "marble";
const LEVELS = {id: "levels", best: "Lowest", min: 1, max: 600000, details: [{id: "falls", max: 99}], boards: ["one", "two"]};

let site: string;
let declared: DeclaredBoards;

async function errorsDuring(use: () => void): Promise<readonly string[]> {
    return (await capturedConsole(use)).errors;
}

function groupIds(game = GAME): readonly string[] | undefined {
    return declared.groupsOf(game)?.map(group => group.id);
}

async function expectRefused(groups: DeclaredGroups, reason: string): Promise<void> {
    writeBuiltGame(site, GAME, groups);
    declared = new DeclaredBoards(site);
    const errors = await errorsDuring(() => {
        expect([reason, groupIds()]).toEqual([reason, []]);
        groupIds();
    });
    expect([reason, errors.length, errors[0]?.includes(reason)]).toEqual([reason, 1, true]);
}

describe("the boards a built game declares", () => {
    beforeEach(() => {
        site = mkdtempSync(join(tmpdir(), "jsengine-declared-boards-"));
        declared = new DeclaredBoards(site);
    });

    afterEach(() => rmSync(site, {recursive: true, force: true}));

    test("come from its LeaderboardSettings asset, with the enum stored by name", async () => {
        writeBuiltGame(site, GAME, [LEVELS, {id: "endless", best: "Highest", min: 0, max: 10, details: [], boards: ["all"]}]);
        const errors = await errorsDuring(() => {
            const [levels, endless] = declared.groupsOf(GAME)!;
            expect([levels.best, levels.min, levels.max, levels.boards, levels.details[0].max]).toEqual([LeaderboardBest.Lowest, 1, 600000, ["one", "two"], 99]);
            expect([endless.id, endless.best]).toEqual(["endless", LeaderboardBest.Highest]);
        });
        expect(errors).toEqual([]);
    });

    test("are none for a game without the asset, and unknown for a folder that is no game", () => {
        writeBuiltGameWithoutBoards(site, GAME);
        mkdirSync(join(site, "shared"));
        expect([groupIds(), groupIds("shared"), groupIds("missing")]).toEqual([[], undefined, undefined]);
    });

    test("are unknown for names that are no folder of a game", () => {
        writeBuiltGame(site, GAME, [LEVELS]);
        writeBuiltGame(site, "Marble", [LEVELS]);
        writeFileSync(join(site, PROJECT_MANIFEST_FILE), JSON.stringify({name: "the site"}));
        for (const name of ["", ".", "..", "../marble", "marble/", "Marble", "marble\n", "mar ble", "__proto__", "a".repeat(5000)]) expect([name, groupIds(name)]).toEqual([name, undefined]);
    });

    test("are read again after a rebuild, and gone with the game", () => {
        writeBuiltGame(site, GAME, [LEVELS]);
        expect(groupIds()).toEqual(["levels"]);
        writeBuiltGame(site, GAME, [{...LEVELS, id: "stages"}, {...LEVELS, id: "more"}]);
        expect(groupIds()).toEqual(["stages", "more"]);
        writeBuiltGame(site, GAME, [{...LEVELS, id: "phases"}, {...LEVELS, id: "less"}]);
        const later = new Date(Date.now() + 5000);
        utimesSync(join(site, GAME, LEADERBOARDS_PATH), later, later);
        expect(groupIds()).toEqual(["phases", "less"]);
        writeBuiltGameWithoutBoards(site, GAME);
        expect(groupIds()).toEqual([]);
        rmSync(join(site, GAME), {recursive: true});
        expect(groupIds()).toBeUndefined();
    });

    test("are not read again while the files stay the same", () => {
        writeBuiltGame(site, GAME, [LEVELS]);
        expect(declared.groupsOf(GAME)).toBe(declared.groupsOf(GAME));
    });

    test("are refused as a whole when one is wrong, with one line for each version of the file", async () => {
        await expectRefused([LEVELS, {...LEVELS, id: "a b"}], `the group id "a b"`);
        await expectRefused([LEVELS, LEVELS], `the group id "levels" is there twice`);
        await expectRefused([{...LEVELS, boards: ["one", "one"]}], `the board id "one" is there twice`);
        await expectRefused([{...LEVELS, boards: ["one/two"]}], `the board id "one/two"`);
        await expectRefused([{...LEVELS, details: [{id: "", max: 1}]}], `the detail id ""`);
        await expectRefused([{...LEVELS, details: [{id: "falls", max: -1}]}], `the detail "falls" has a max below 0`);
        await expectRefused([{...LEVELS, min: 2, max: 1}], `the group "levels" has a min above its max`);
        await expectRefused([{...LEVELS, best: "lowest"}], `expected one of "Lowest", "Highest"`);
        await expectRefused([{...LEVELS, max: 1.5}], "expected a whole number");
        await expectRefused([{...LEVELS, extra: 1}], `has no field "extra"`);
        await expectRefused({}, "expected an array");
    });

    test("are refused when a file is broken or missing, and work once it is repaired", async () => {
        writeBuiltGame(site, GAME, [LEVELS]);
        writeBuiltFile(site, GAME, LEADERBOARDS_PATH, "{");
        const errors = await errorsDuring(() => {
            expect([groupIds(), groupIds()]).toEqual([[], []]);
            rmSync(join(site, GAME, LEADERBOARDS_PATH));
            expect([groupIds(), groupIds()]).toEqual([[], []]);
            writeBuiltFile(site, GAME, PROJECT_MANIFEST_FILE, "[]");
            expect([groupIds(), groupIds()]).toEqual([[], []]);
            writeBuiltGame(site, GAME, [LEVELS]);
            expect(groupIds()).toEqual(["levels"]);
        });
        expect(errors.map(error => ["is not valid JSON", "does not exist", "must hold a JSON object"].findIndex(reason => error.includes(reason)))).toEqual([0, 1, 2]);
    });
});
