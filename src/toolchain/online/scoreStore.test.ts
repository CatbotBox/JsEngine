import {Database} from "bun:sqlite";
import {chmodSync, existsSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {LeaderboardBest} from "../../engine/leaderboards";
import type {LeaderboardPage, LeaderboardRow} from "../../engine/leaderboards";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {MOST_KEPT_ROWS, scoresFileIn, ScoreStore} from "./scoreStore";

const GAME = "marble";
const LEVEL = {group: "levels", board: "one"};
const OTHER_LEVEL = {group: "levels", board: "two"};
const {Highest, Lowest} = LeaderboardBest;
const TEAMS = {group: "teams", board: "hard"};
const PERMISSION_BITS = 0o777;
const NEWER_FORMAT = 2;
const HAS_PERMISSIONS = process.platform !== "win32";

let base: string;
let folder: string;
let store: ScoreStore;

function keep(name: string, score: number, best = Highest, key = LEVEL, game = GAME): LeaderboardPage {
    return store.keep(game, key, best, {name, score, details: {falls: score % 7}});
}

function page(nameOrNone?: string, best = Highest, key = LEVEL, game = GAME): LeaderboardPage {
    return store.page(game, key, best, nameOrNone);
}

function keepTeam(name: string, score: number, best = Highest): void {
    store.keepTeam(GAME, TEAMS, best, {name, score, details: {wave: score % 7}});
}

function teams(nameOrNone?: string): LeaderboardPage {
    return page(nameOrNone, Highest, TEAMS);
}

function addsPlayer(name: string, score: number): boolean {
    return store.addsPlayer(GAME, LEVEL, Highest, {name, score, details: {falls: 0}});
}

function shown(rows: readonly LeaderboardRow[]): readonly string[] {
    return rows.map(({place, name, score}) => `${place} ${name} ${score}`);
}

function permissionsOf(path: string): number {
    return statSync(path).mode & PERMISSION_BITS;
}

describe("the score store", () => {
    beforeEach(() => {
        base = mkdtempSync(join(tmpdir(), "jsengine-score-store-"));
        folder = join(base, "data", "online");
        store = new ScoreStore(folder);
    });

    afterEach(() => {
        store.close();
        rmSync(base, {recursive: true, force: true});
    });

    test("reads as empty and makes no file before the first score", () => {
        expect(page("Mia")).toEqual({count: 0, rows: []});
        expect([addsPlayer("Mia", 5), store.boards(undefined), store.remove("Mia", undefined), store.clear({game: GAME, ...LEVEL})]).toEqual([true, [], 0, 0]);
        expect(existsSync(join(base, "data"))).toBe(false);
        keep("Mia", 5);
        expect(existsSync(scoresFileIn(folder))).toBe(true);
    });

    test("ranks the best first in both directions and keeps the details", () => {
        for (const [name, score] of [["Mia", 20], ["Tom", 30], ["Ida", 10]] as const) keep(name, score);
        expect(shown(page().rows)).toEqual(["1 Tom 30", "2 Mia 20", "3 Ida 10"]);
        expect(page().rows[0]).toEqual({place: 1, name: "Tom", score: 30, details: {falls: 2}});
        for (const [name, score] of [["Mia", 20], ["Tom", 30], ["Ida", 10]] as const) keep(name, score, Lowest, OTHER_LEVEL);
        expect(shown(page(undefined, Lowest, OTHER_LEVEL).rows)).toEqual(["1 Ida 10", "2 Mia 20", "3 Tom 30"]);
    });

    test("puts the earlier of two equal scores first, and an improved score after its equals", () => {
        keep("Mia", 10);
        keep("Tom", 20);
        keep("Ida", 20);
        expect(shown(page().rows)).toEqual(["1 Tom 20", "2 Ida 20", "3 Mia 10"]);
        keep("Mia", 20);
        expect(shown(page().rows)).toEqual(["1 Tom 20", "2 Ida 20", "3 Mia 20"]);
        keep("Tom", 20);
        expect(shown(page().rows)).toEqual(["1 Tom 20", "2 Ida 20", "3 Mia 20"]);
    });

    test("keeps a player's best score with its details and the latest spelling on every board", () => {
        keep("Mia", 20);
        keep("Mia", 40, Highest, OTHER_LEVEL);
        keep("Mia", 5, Highest, LEVEL, "tanks");
        const kept = keep("MIA", 15);
        expect(kept).toEqual({count: 1, rows: [{place: 1, name: "MIA", score: 20, details: {falls: 6}}], own: {place: 1, name: "MIA", score: 20, details: {falls: 6}}});
        expect([page(undefined, Highest, OTHER_LEVEL).rows[0].name, page(undefined, Highest, LEVEL, "tanks").rows[0].name]).toEqual(["MIA", "MIA"]);
        expect(shown(keep("mia", 21).rows)).toEqual(["1 mia 21"]);
        expect([addsPlayer("mIa", 99), addsPlayer("Tom", 1)]).toEqual([false, true]);
    });

    test("holds the largest and smallest scores exactly", () => {
        keep("Mia", Number.MAX_SAFE_INTEGER);
        keep("Tom", Number.MAX_SAFE_INTEGER - 1);
        keep("Ida", -Number.MAX_SAFE_INTEGER);
        keep("Zoe", -0);
        expect(page().rows.map(({score}) => score)).toEqual([Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER - 1, 0, -Number.MAX_SAFE_INTEGER]);
    });

    test("shows ten rows and the player's own row below them", () => {
        for (let index = 1; index <= 12; index++) keep(`P${index}`, 100 - index);
        const {count, rows, own} = page("p12");
        expect([count, rows.length, own?.place, own?.name]).toEqual([12, 10, 12, "P12"]);
        expect(page("P3").own?.place).toBe(3);
        expect(page("Nobody").own).toBeUndefined();
        expect(page().own).toBeUndefined();
    });

    test("drops the worst row of a full board, the new one too when it is the worst", () => {
        for (let index = 1; index <= MOST_KEPT_ROWS; index++) keep(`P${index}`, index);
        const worse = keep("Late", 1);
        expect([worse.count, worse.own, page("P1").own?.place]).toEqual([MOST_KEPT_ROWS, undefined, MOST_KEPT_ROWS]);
        expect([addsPlayer("Late", 1), addsPlayer("Late", 2)]).toEqual([false, true]);
        const better = keep("Late", 2);
        expect([better.count, better.own?.place, page("P1").own]).toEqual([MOST_KEPT_ROWS, MOST_KEPT_ROWS, undefined]);
        expect(keep("Best", 999).own?.place).toBe(1);
        expect([page("P2").own?.place, page("Late").own]).toEqual([MOST_KEPT_ROWS, undefined]);
    });

    test("keeps its rows when it is opened again", () => {
        keep("Mia", 20);
        keep("Tom", 20);
        store.close();
        expect(readdirSync(folder)).toEqual(["scores.sqlite"]);
        store = new ScoreStore(folder);
        keep("Ida", 20);
        expect(shown(page().rows)).toEqual(["1 Mia 20", "2 Tom 20", "3 Ida 20"]);
    });

    test("shares one file with another store", () => {
        const other = new ScoreStore(folder);
        expect(other.page(GAME, LEVEL, Highest, undefined).count).toBe(0);
        keep("Mia", 20);
        other.keep(GAME, LEVEL, Highest, {name: "Tom", score: 20, details: {}});
        keep("Ida", 20);
        expect(shown(other.page(GAME, LEVEL, Highest, undefined).rows)).toEqual(["1 Mia 20", "2 Tom 20", "3 Ida 20"]);
        expect(other.remove("mia", undefined)).toBe(1);
        expect(shown(page().rows)).toEqual(["1 Tom 20", "2 Ida 20"]);
        other.close();
        expect(page().count).toBe(2);
    });

    test("starts over when its file was deleted or replaced while it was open", () => {
        keep("Mia", 20);
        rmSync(folder, {recursive: true});
        expect(page().count).toBe(0);
        expect(keep("Tom", 10).count).toBe(1);
        const again = new ScoreStore(folder);
        expect(shown(again.page(GAME, LEVEL, Highest, undefined).rows)).toEqual(["1 Tom 10"]);
        again.close();
    });

    test("lists boards, removes a player and clears a board", () => {
        keep("Mia", 20);
        keep("Tom", 30);
        keep("Mia", 20, Lowest, OTHER_LEVEL);
        keep("Tom", 30, Lowest, OTHER_LEVEL);
        keep("Mia", 1, Highest, LEVEL, "tanks");
        expect(store.boards(undefined).map(({path, rows}) => [path, ...shown(rows)])).toEqual([
            ["marble/levels/one", "1 Tom 30", "2 Mia 20"],
            ["marble/levels/two", "1 Mia 20", "2 Tom 30"],
            ["tanks/levels/one", "1 Mia 1"],
        ]);
        expect(store.boards("tanks").map(({path}) => path)).toEqual(["tanks/levels/one"]);
        expect([store.remove("MIA", {game: GAME, ...LEVEL}), store.remove("mia", undefined), store.remove("mia", undefined)]).toEqual([1, 2, 0]);
        expect([store.clear({game: GAME, ...LEVEL}), store.clear({game: GAME, ...LEVEL})]).toEqual([1, 0]);
        expect(store.boards(undefined).map(({path}) => path)).toEqual(["marble/levels/two"]);
    });

    test("keeps one row a team, whatever the order and case of its names, with its best score", () => {
        keepTeam("Tom, Mia", 20);
        keepTeam("mia, TOM", 10);
        keepTeam("Tom, Mia, Ida", 15);
        keepTeam("Mia", 5);
        expect(shown(teams().rows)).toEqual(["1 Tom, Mia 20", "2 Tom, Mia, Ida 15", "3 Mia 5"]);
        keepTeam("mia, TOM", 21);
        expect(teams().rows[0]).toEqual({place: 1, name: "mia, TOM", score: 21, details: {wave: 0}});
    });

    test("has as own row the best team of the asking player, by the whole name", () => {
        for (const [name, score] of [["Tom, Mia", 20], ["Mia, Ida", 30], ["Miae, Tom", 40]] as const) keepTeam(name, score);
        expect(["mia", "TOM", "ida", "Mi", "e", "", undefined].map(name => teams(name).own?.name)).toEqual(["Mia, Ida", "Miae, Tom", "Mia, Ida", undefined, undefined, undefined, undefined]);
        for (let index = 1; index <= 12; index++) keepTeam(`P${index}, Q`, 100 + index);
        const {rows, own} = teams("Mia");
        expect([rows.length, own?.place, own?.name]).toEqual([10, 14, "Mia, Ida"]);
    });

    test("leaves teams alone when one of their players writes the name in another way", () => {
        keepTeam("Mia, Tom", 20);
        keepTeam("Mia", 10);
        expect(addsPlayer("Mia", 1)).toBe(true);
        keep("MIA", 5);
        keepTeam("mia", 3);
        expect([shown(teams().rows), shown(page().rows)]).toEqual([["1 Mia, Tom 20", "2 Mia 10"], ["1 MIA 5"]]);
    });

    test("keeps the best teams of a full board", () => {
        for (let index = 1; index <= MOST_KEPT_ROWS + 1; index++) keepTeam(`P${index}, Mia`, index);
        expect([teams("P1").own, teams("P2").own?.place, teams("mia").own?.place, teams().count]).toEqual([undefined, MOST_KEPT_ROWS, 1, MOST_KEPT_ROWS]);
    });

    test("removes a player with the teams the player was in, or one team", () => {
        for (const name of ["Mia, Tom", "Tom, Ida, Mia", "Ida, Tom", "Mia", "Miae, Tom"]) keepTeam(name, 20);
        keep("Mia", 20);
        keep("Tom", 10);
        expect([store.removeTeam("tom, MIA", {game: "tanks", ...TEAMS}), store.removeTeam("tom, MIA", {game: GAME, ...TEAMS}), store.removeTeam("tom, MIA", undefined)]).toEqual([0, 1, 0]);
        expect(teams().count).toBe(4);
        expect([store.remove("mia", {game: GAME, ...TEAMS}), store.remove("mia", undefined)]).toEqual([2, 1]);
        expect([teams().rows, page().rows].map(rows => rows.map(({name}) => name))).toEqual([["Ida, Tom", "Miae, Tom"], ["Tom"]]);
    });

    test("takes hostile text as text", () => {
        const name = "x' or 1=1 --";
        keep("Mia", 20);
        expect(store.keep(`${GAME}'; drop table scores; --`, LEVEL, Highest, {name, score: 1, details: {["__proto__"]: 3}}).rows[0]).toEqual({place: 1, name, score: 1, details: JSON.parse(`{"__proto__":3}`)});
        expect([store.remove("' or ''='", undefined), page().count]).toEqual([0, 1]);
    });

    test("refuses a file of a newer version with a clear sentence", () => {
        keep("Mia", 20);
        store.close();
        const newer = new Database(scoresFileIn(folder));
        newer.run(`pragma user_version = ${NEWER_FORMAT}`);
        newer.close();
        for (const use of [() => page(), () => keep("Mia", 30), () => store.boards(undefined)]) expect(use).toThrow("was written by a newer version of JsEngine (its format is 2, this version reads 1)");
    });

    test("fails on a file that is no database and leaves it alone", () => {
        keep("Mia", 20);
        store.close();
        const text = "these are not scores ".repeat(100);
        writeFileSync(scoresFileIn(folder), text);
        expect(() => page()).toThrow("not a database");
        expect(() => keep("Mia", 30)).toThrow("not a database");
        expect(statSync(scoresFileIn(folder)).size).toBe(text.length);
    });

    if (HAS_PERMISSIONS) test("is readable by its owner only, next to a folder it did not make too", () => {
        keep("Mia", 20);
        expect([join(base, "data"), folder].map(permissionsOf)).toEqual([0o700, 0o700]);
        const names = readdirSync(folder);
        expect(names.sort()).toEqual(["scores.sqlite", "scores.sqlite-shm", "scores.sqlite-wal"]);
        expect(names.map(name => permissionsOf(join(folder, name)))).toEqual([0o600, 0o600, 0o600]);
        chmodSync(base, 0o755);
        const beside = new ScoreStore(base);
        beside.keep(GAME, LEVEL, Highest, {name: "Mia", score: 1, details: {}});
        beside.close();
        expect([permissionsOf(base), permissionsOf(scoresFileIn(base))]).toEqual([0o755, 0o600]);
    });
});
