import {existsSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {LeaderboardBest} from "../../engine/leaderboards";
import {capturedConsole} from "../../engine/testing/consoleCapture";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {EXIT_FAILURE, EXIT_SUCCESS} from "../cliArguments";
import {scoresFileIn, ScoreStore} from "../online/scoreStore";
import {cliFailureOf, usageErrorOf} from "../testing/cliFailures";
import {scoresCommand} from "./scores";

const DASHED_NAME = "--bob";

let base: string;
let folder: string;
let serving: ScoreStore;

async function printedBy(...args: readonly string[]): Promise<readonly string[]> {
    const {logs} = await capturedConsole(async () => expect(await scoresCommand([...args, "--online-data", folder])).toBe(EXIT_SUCCESS));
    return logs.flatMap(text => text.split("\n"));
}

function keep(game: string, board: string, name: string, score: number): void {
    serving.keep(game, {group: "levels", board}, LeaderboardBest.Lowest, {name, score, details: {falls: score % 10, jewels: 3}});
}

function keepTeam(name: string, score: number): void {
    serving.keepTeam("swarm", {group: "teams", board: "HARD"}, LeaderboardBest.Highest, {name, score, details: {wave: 3}});
}

describe("jsengine scores", () => {
    beforeEach(() => {
        base = mkdtempSync(join(tmpdir(), "jsengine-scores-command-"));
        folder = join(base, "online");
        serving = new ScoreStore(folder);
    });

    afterEach(() => {
        serving.close();
        rmSync(base, {recursive: true, force: true});
    });

    test("says so and makes nothing when there are no scores", async () => {
        const file = scoresFileIn(folder);
        expect(await printedBy("list")).toEqual([`no scores in ${file}`]);
        expect(await printedBy("list", "marble")).toEqual([`no scores for marble in ${file}`]);
        expect(await printedBy("remove", "Mia")).toEqual(["removed 0 scores of Mia"]);
        expect(await printedBy("clear", "marble/levels/one")).toEqual(["removed 0 scores from marble/levels/one"]);
        expect(existsSync(folder)).toBe(false);
    });

    test("lists every board, or those of one game, while the server has the file open", async () => {
        keep("marble", "one", "Mia", 1234);
        keep("marble", "one", "Old Tom", 98);
        keep("tanks", "one", "Mia", 5);
        const marble = ["marble/levels/one: 2 scores", "  1.  Old Tom  98    falls=8 jewels=3", "  2.  Mia      1234  falls=4 jewels=3"];
        expect(await printedBy("list")).toEqual([...marble, "tanks/levels/one: 1 score", "  1.  Mia  5  falls=5 jewels=3"]);
        expect(await printedBy("list", "marble")).toEqual(marble);
    });

    test("removes a player from one board or everywhere, compared like the server does", async () => {
        for (const board of ["one", "two", "three"]) keep("marble", board, "Mia", 10);
        keep("marble", "one", "Tom", 20);
        expect(await printedBy("remove", "mia", "marble/levels/one")).toEqual(["removed 1 score of mia from marble/levels/one"]);
        expect(await printedBy("remove", " MIA ")).toEqual(["removed 2 scores of MIA"]);
        expect((await printedBy("list")).length).toBe(2);
        expect((await printedBy("remove", "Mia"))).toEqual(["removed 0 scores of Mia"]);
    });

    test("lists teams as they are shown, and removes one team or every team of a player", async () => {
        for (const [name, score] of [["Tom, Mia", 90], ["Mia, Tom, Ida", 80], ["Ida, Tom", 70]] as const) keepTeam(name, score);
        keep("marble", "one", "Mia", 10);
        expect((await printedBy("list", "swarm"))[1]).toBe("  1.  Tom, Mia       90  wave=3");
        expect(await printedBy("remove", "mia,tom")).toEqual(["removed 1 score of the team mia, tom"]);
        expect(await printedBy("remove", "Mia, Tom", "swarm/teams/HARD")).toEqual(["removed 0 scores of the team Mia, Tom from swarm/teams/HARD"]);
        expect(await printedBy("remove", "Mia")).toEqual(["removed 2 scores of Mia"]);
        expect(await printedBy("list")).toEqual(["swarm/teams/HARD: 1 score", "  1.  Ida, Tom  70  wave=3"]);
    });

    test("removes a name that looks like an option", async () => {
        for (const board of ["one", "two"]) keep("marble", board, DASHED_NAME, 10);
        expect(await printedBy("remove", DASHED_NAME, "marble/levels/one")).toEqual([`removed 1 score of ${DASHED_NAME} from marble/levels/one`]);
        expect(await printedBy("remove", DASHED_NAME)).toEqual([`removed 1 score of ${DASHED_NAME}`]);
    });

    test("clears one board", async () => {
        for (const name of ["Mia", "Tom"]) for (const board of ["one", "two"]) keep("marble", board, name, 10);
        expect(await printedBy("clear", "marble/levels/one")).toEqual(["removed 2 scores from marble/levels/one"]);
        expect((await printedBy("list"))[0]).toBe("marble/levels/two: 2 scores");
    });

    test("explains arguments it cannot use", async () => {
        expect(await usageErrorOf(scoresCommand([]))).toBe("jsengine scores needs one of list, remove, clear first");
        expect(await usageErrorOf(scoresCommand(["show"]))).toBe(`jsengine scores needs one of list, remove, clear first; got "show"`);
        for (const board of ["marble", "marble/levels", "marble/levels/one/more", "Marble/levels/one", "marble//one", "marble/lev els/one", "../levels/one"]) {
            const message = `a board is <game>/<group>/<board>, e.g. marble/levels/level-1; got "${board}" (jsengine scores list prints them)`;
            expect([await usageErrorOf(scoresCommand(["clear", board])), await usageErrorOf(scoresCommand(["remove", "Mia", board]))]).toEqual([message, message]);
        }
        expect(await usageErrorOf(scoresCommand(["list", "../marble"]))).toBe(`a game is the name of its folder on the site, in small letters, digits and "-"; got "../marble"`);
        expect(await usageErrorOf(scoresCommand(["remove", "..."]))).toBe(`"..." is not a name a player can have`);
        for (const team of [",", "a, b, c, d, e"]) expect(await usageErrorOf(scoresCommand(["remove", team]))).toBe(`"${team}" is not a team; a team is the names of its players with commas between them, e.g. "Mia, Tom"`);
        expect(await usageErrorOf(scoresCommand(["remove"]))).toBe("jsengine scores remove takes <name> [<game>/<group>/<board>], with quotes around a name that has spaces and around the names of a team; got 0 arguments");
        expect(await usageErrorOf(scoresCommand(["clear"]))).toBe("jsengine scores clear takes <game>/<group>/<board>; got 0 arguments");
        expect(await usageErrorOf(scoresCommand(["list", "--project", "x"]))).toBe("jsengine scores has no option --project; it takes --online-data, --full (jsengine help scores)");
    });

    test("fails with the file's name when it cannot be read", async () => {
        keep("marble", "one", "Mia", 10);
        serving.close();
        writeFileSync(scoresFileIn(folder), "these are not scores ".repeat(100));
        const {message, exitCode} = await cliFailureOf(scoresCommand(["list", "--online-data", folder]));
        expect([message, exitCode]).toEqual([`the scores in ${scoresFileIn(folder)} can't be used: file is not a database`, EXIT_FAILURE]);
    });
});
