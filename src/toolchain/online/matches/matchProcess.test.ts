import type {TeamScoreReport} from "../../../engine/platform";
import {beforeEach, describe, expect, test} from "../../../engine/testing/harness";
import {nextTask} from "../../../engine/testing/promises";
import {KEPT_ERROR_BYTES, lastTextOf} from "./matchChild";
import type {MatchChildEnd} from "./matchChild";
import {MATCH_START_TIMEOUT_MS, MATCH_STOP_GRACE_MS, MatchEnd, MatchProcess, TEAM_SCORE_INTERVAL_MS} from "./matchProcess";
import {BROKE_DOWN, EXITED, FakeChildren, KILLED, ManualClock} from "./matchTestRig";
import type {FakeChild} from "./matchTestRig";
import {MATCH_SILENCE_MS, MAX_ERROR_BYTES_PER_INTERVAL, MAX_MATCH_MEMORY_BYTES, MAX_REPORTS_PER_INTERVAL, SIGN_OF_LIFE_INTERVAL_MS} from "./matchWatch";

const FILES = {script: "/site-match-servers/tanks.js", dataDirectory: "/site/tanks"};
const PORT = 43210;
const STOP = {kind: "stop"} as const;
const TEAM_SCORE = {kind: "teamScore", group: "coop", board: "hard", score: 700, details: {wave: 3}};
const ESCAPE = "\u001b";

let clock: ManualClock;
let process: MatchProcess;
let child: FakeChild;
let ends: (readonly [MatchEnd, string])[];
let ports: (number | undefined)[];
let failures: number;
let teamScores: TeamScoreReport[];
let errorsRead: number;

function endedAfter(end: MatchChildEnd): MatchEnd {
    child.end(end);
    return ends[0][0];
}

async function* chunksOf(...texts: readonly string[]): AsyncGenerator<Uint8Array> {
    for (const text of texts) yield new TextEncoder().encode(text);
}

function startProcess(): void {
    clock = new ManualClock();
    ends = [];
    ports = [];
    failures = 0;
    teamScores = [];
    const children = new FakeChildren();
    process = new MatchProcess({files: FILES, startChild: children.start, clock, teamScored: report => teamScores.push(report), failed: () => failures++, ended: (end, problem) => ends.push([end, problem])});
    [child] = children.started;
    void process.listening.then(port => ports.push(port));
}

describe("the process of a match", () => {
    beforeEach(startProcess);

    test("is asked to serve its game's folder on a free port of this computer only", async () => {
        expect([child.script, child.requests]).toEqual([FILES.script, [{kind: "start", port: 0, directory: FILES.dataDirectory, reach: "thisComputer"}]]);
        child.listen(PORT);
        await nextTask();
        clock.pass(MATCH_START_TIMEOUT_MS * 2);
        expect([ports, child.kills, ends]).toEqual([[PORT], 0, []]);
    });

    test("is killed as crashed when it never answers, or answers nonsense", async () => {
        for (const nonsense of [undefined, "listening", {kind: "listening"}, {kind: "listening", port: "80", lanAddresses: []}]) child.report(nonsense);
        clock.pass(MATCH_START_TIMEOUT_MS - 1);
        await nextTask();
        expect([ports, child.kills]).toEqual([[], 0]);
        clock.pass(1);
        await nextTask();
        expect([ports, child.kills, failures]).toEqual([[undefined], 1, 1]);
        expect(endedAfter(KILLED)).toBe(MatchEnd.Crashed);
    });

    test("is killed as crashed when it could not start, for the reason it gave", async () => {
        child.report({kind: "failed", reason: "no such scene"});
        await nextTask();
        expect([ports, child.kills]).toEqual([[undefined], 1]);
        child.end(KILLED);
        expect(ends).toEqual([[MatchEnd.Crashed, "no such scene"]]);
    });

    test("has crashed when it ends while it starts, whatever its exit code", async () => {
        expect(endedAfter(EXITED)).toBe(MatchEnd.Crashed);
        await nextTask();
        expect(ports).toEqual([undefined]);
    });

    test("has finished when it ends by itself without an error, or is asked to from outside", () => {
        child.listen(PORT);
        expect(endedAfter(EXITED)).toBe(MatchEnd.Finished);
        for (const signalOrNull of ["SIGINT", "SIGTERM"]) {
            ends = [];
            expect(endedAfter({exitCodeOrNull: null, signalOrNull})).toBe(MatchEnd.Finished);
        }
    });

    test("has crashed when it breaks down or is killed", () => {
        child.listen(PORT);
        child.end(BROKE_DOWN);
        child.end(KILLED);
        expect(ends).toEqual([[MatchEnd.Crashed, "it ended with exit code 1"], [MatchEnd.Crashed, "it was ended by SIGKILL"]]);
    });

    test("is asked to stop once, and killed when it ignores that", async () => {
        let hasExited = false;
        child.listen(PORT);
        void process.stop().then(() => hasExited = true);
        void process.stop();
        clock.pass(MATCH_STOP_GRACE_MS - 1);
        await nextTask();
        expect([child.requests.slice(1), child.kills, hasExited]).toEqual([[STOP], 0, false]);
        clock.pass(1);
        expect(child.kills).toBe(1);
        expect(endedAfter(KILLED)).toBe(MatchEnd.Finished);
        await nextTask();
        expect(hasExited).toBe(true);
    });

    test("is left alone once it has stopped in time", () => {
        child.listen(PORT);
        void process.stop();
        expect(endedAfter(EXITED)).toBe(MatchEnd.Finished);
        clock.pass(MATCH_STOP_GRACE_MS * 2);
        expect(child.kills).toBe(0);
    });
});

describe("a match that is watched", () => {
    beforeEach(() => {
        startProcess();
        child.listen(PORT);
        child.questions = 0;
    });

    test("is asked for a sign of life every two seconds, and left alone while it answers", () => {
        clock.pass(SIGN_OF_LIFE_INTERVAL_MS * 100);
        expect([child.questions, child.kills, failures]).toEqual([100, 0, 0]);
        child.residentBytesOrFrozen = MAX_MATCH_MEMORY_BYTES;
        clock.pass(SIGN_OF_LIFE_INTERVAL_MS);
        expect(child.kills).toBe(0);
    });

    test("is killed without a polite stop ten seconds after the first question it leaves open", () => {
        child.residentBytesOrFrozen = undefined;
        clock.pass(SIGN_OF_LIFE_INTERVAL_MS + MATCH_SILENCE_MS - 1);
        expect([child.kills, failures]).toEqual([0, 0]);
        clock.pass(1);
        expect([child.kills, failures, child.requests.map(({kind}) => kind)]).toEqual([1, 1, ["start"]]);
        clock.pass(MATCH_SILENCE_MS * 2);
        child.end(KILLED);
        expect([child.questions, child.kills, ends]).toEqual([5, 1, [[MatchEnd.Crashed, "it gave no sign of life for 10000 ms"]]]);
    });

    test("may be late now and then", () => {
        for (let pause = 0; pause < 10; pause++) {
            child.residentBytesOrFrozen = undefined;
            clock.pass(MATCH_SILENCE_MS - SIGN_OF_LIFE_INTERVAL_MS);
            child.residentBytesOrFrozen = 1;
            clock.pass(SIGN_OF_LIFE_INTERVAL_MS);
        }
        expect(child.kills).toBe(0);
    });

    test("is killed above its share of memory", () => {
        child.residentBytesOrFrozen = MAX_MATCH_MEMORY_BYTES * 2;
        clock.pass(SIGN_OF_LIFE_INTERVAL_MS);
        child.end(KILLED);
        expect([child.kills, failures, ends]).toEqual([1, 1, [[MatchEnd.Crashed, "it used 640 MB of memory"]]]);
    });

    test("is killed when it floods the site with messages or errors, and heard no more", () => {
        for (let second = 0; second < 10; second++) {
            for (let count = 1; count < MAX_REPORTS_PER_INTERVAL; count++) child.report({kind: "alive", residentBytes: 1});
            child.printErrors(MAX_ERROR_BYTES_PER_INTERVAL);
            clock.pass(SIGN_OF_LIFE_INTERVAL_MS);
        }
        expect(child.kills).toBe(0);
        child.printErrors(MAX_ERROR_BYTES_PER_INTERVAL + 1);
        expect([child.kills, failures]).toEqual([1, 1]);
        for (let count = 0; count < MAX_REPORTS_PER_INTERVAL * 2; count++) child.report({kind: "alive", residentBytes: MAX_MATCH_MEMORY_BYTES * 2});
        child.end(KILLED);
        expect([child.kills, failures, ends]).toEqual([1, 1, [[MatchEnd.Crashed, "it printed too many errors"]]]);
    });

    test("is killed when it floods the site with messages while it starts or stops", () => {
        void process.stop();
        for (let count = 0; count < MAX_REPORTS_PER_INTERVAL; count++) child.report("again");
        child.end(KILLED);
        expect([child.kills, ends]).toEqual([1, [[MatchEnd.Crashed, "it sent the site too many messages"]]]);
    });

    test("shows that it is alive with the answer to a later question only, once", () => {
        let signs = 0;
        child.residentBytesOrFrozen = undefined;
        clock.pass(SIGN_OF_LIFE_INTERVAL_MS * 2);
        process.onNextSignOfLife(() => signs++);
        for (let count = 0; count < 3; count++) child.showAlive();
        expect(signs).toBe(0);
        clock.pass(SIGN_OF_LIFE_INTERVAL_MS);
        expect(signs).toBe(0);
        child.showAlive();
        child.showAlive();
        expect(signs).toBe(1);
    });

    test("is not asked any more once it stops", () => {
        void process.stop();
        clock.pass(MATCH_SILENCE_MS * 2);
        expect([child.questions, ends]).toEqual([0, []]);
    });
});

describe("the team scores of a match", () => {
    beforeEach(() => {
        startProcess();
        child.listen(PORT);
        clock.pass(SIGN_OF_LIFE_INTERVAL_MS);
    });

    test("are passed on without anything else that was sent along", () => {
        child.report({...TEAM_SCORE, names: ["Eve"], port: 80});
        expect(teamScores).toEqual([{group: "coop", board: "hard", score: 700, details: {wave: 3}}]);
    });

    test("are at most one every five seconds, however many are sent in a row", () => {
        for (let score = 1; score <= MAX_REPORTS_PER_INTERVAL - 1; score++) child.report({...TEAM_SCORE, score});
        clock.pass(TEAM_SCORE_INTERVAL_MS - 1);
        child.report({...TEAM_SCORE, score: 200});
        clock.pass(1);
        child.report({...TEAM_SCORE, score: 300});
        expect([teamScores.map(({score}) => score), child.kills]).toEqual([[1, 300], 0]);
    });

    test("count as messages, so a flood of them ends the match", () => {
        for (let score = 0; score <= MAX_REPORTS_PER_INTERVAL; score++) child.report({...TEAM_SCORE, score});
        clock.pass(TEAM_SCORE_INTERVAL_MS);
        child.report(TEAM_SCORE);
        expect([teamScores.length, child.kills, failures]).toEqual([1, 1, 1]);
    });

    test("that are malformed are dropped and hold up no good one", () => {
        for (const wrong of [{group: "x".repeat(1_000_000)}, {score: "700"}, {details: {wave: {wave: 3}}}, {board: undefined}]) child.report({...TEAM_SCORE, ...wrong});
        child.report(TEAM_SCORE);
        expect([teamScores.length, child.kills]).toEqual([1, 0]);
    });
});

describe("the last errors of a match", () => {
    beforeEach(() => {
        errorsRead = 0;
    });

    function lastOf(...texts: readonly string[]): Promise<string> {
        return lastTextOf(chunksOf(...texts), bytes => errorsRead += bytes);
    }

    test("are the end of what it wrote, cut to four KiB", async () => {
        const text = await lastOf("first", "x".repeat(KEPT_ERROR_BYTES), "last");
        expect([text.length, text.endsWith("xlast"), text.startsWith("x")]).toEqual([KEPT_ERROR_BYTES, true, true]);
        expect([await lastOf(), errorsRead]).toEqual(["", KEPT_ERROR_BYTES + "firstlast".length]);
    });

    test("can't steer the terminal they are printed on", async () => {
        expect(await lastOf(`${ESCAPE}[2J one\r\n\ttwo\u0007\u009b31m\u0000`)).toBe("[2J one\n\ttwo31m");
    });
});
