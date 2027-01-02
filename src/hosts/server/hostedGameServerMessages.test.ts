import {describe, expect, test} from "../../engine/testing/harness";
import {HostedServerReach, isHostedGameServerReport, isHostedGameServerRequest, isHostedGameServerSignOfLife, isHostedGameServerTeamScore, MOST_TEAM_SCORE_DETAILS} from "./hostedGameServerMessages";

const START = {kind: "start", port: 7790, directory: "/game/web/tanks"};

describe("isHostedGameServerRequest", () => {
    test("takes a start for either reach, with or without the site's own pages, a stop and the question for a sign of life", () => {
        for (const reach of Object.values(HostedServerReach)) expect([reach, isHostedGameServerRequest({...START, reach})]).toEqual([reach, true]);
        const reach = HostedServerReach.ThisComputer;
        expect(isHostedGameServerRequest({...START, reach, allowedOrigins: ["https://games.example"]})).toBe(true);
        expect(isHostedGameServerRequest({...START, reach, allowedOrigins: []})).toBe(true);
        for (const kind of ["stop", "signOfLife"]) expect([kind, isHostedGameServerRequest({kind})]).toEqual([kind, true]);
    });

    test("refuses a start that doesn't say who may reach the server", () => {
        for (const reach of [undefined, null, "", "everyone", "LocalNetwork", 0]) expect([reach, isHostedGameServerRequest({...START, reach})]).toEqual([reach, false]);
    });

    test("refuses a start without a usable port or folder, or with pages that are not a list of text", () => {
        const reach = HostedServerReach.ThisComputer;
        for (const wrong of [{port: 80}, {port: "7790"}, {directory: undefined}, {kind: "restart"}, {allowedOrigins: "https://games.example"}, {allowedOrigins: [7]}]) {
            expect([wrong, isHostedGameServerRequest({...START, reach, ...wrong})]).toEqual([wrong, false]);
        }
    });
});

describe("isHostedGameServerSignOfLife", () => {
    test("takes the answer of a running server with its memory, which reports no start", () => {
        const answer = {kind: "alive", residentBytes: 120_000_000};
        expect([isHostedGameServerSignOfLife(answer), isHostedGameServerReport(answer)]).toEqual([true, false]);
    });

    test("refuses anything else", () => {
        for (const wrong of [undefined, null, "alive", {kind: "alive"}, {kind: "alive", residentBytes: "1"}, {kind: "alive", residentBytes: Number.NaN}, {kind: "listening", residentBytes: 1}]) expect([wrong, isHostedGameServerSignOfLife(wrong)]).toEqual([wrong, false]);
    });
});

describe("isHostedGameServerTeamScore", () => {
    const REPORT = {kind: "teamScore", group: "coop", board: "hard", score: 700, details: {wave: 3}};
    const LONG_TEXT = "x".repeat(1_000_000);

    function detailsOf(count: number): Record<string, number> {
        return Object.fromEntries(Array.from({length: count}, (_, index) => [`detail${index}`, index]));
    }

    test("takes a score with a few details or none, which is no other report", () => {
        for (const details of [{}, {wave: 3}, detailsOf(MOST_TEAM_SCORE_DETAILS)]) expect([details, isHostedGameServerTeamScore({...REPORT, details})]).toEqual([details, true]);
        expect([isHostedGameServerReport(REPORT), isHostedGameServerSignOfLife(REPORT)]).toEqual([false, false]);
    });

    test("refuses ids that name no board", () => {
        for (const id of [undefined, null, 5, "", "a/b", "a b", "<b>", ["coop"], {toString: () => "coop"}, LONG_TEXT]) {
            expect([isHostedGameServerTeamScore({...REPORT, group: id}), isHostedGameServerTeamScore({...REPORT, board: id})]).toEqual([false, false]);
        }
    });

    test("refuses scores that are not whole numbers", () => {
        for (const score of [undefined, null, "700", 7.5, Number.NaN, Infinity, 2 ** 60, [700], {}]) expect([score, isHostedGameServerTeamScore({...REPORT, score})]).toEqual([score, false]);
    });

    test("refuses details that are nested, too many or not whole numbers", () => {
        const wrong = [undefined, null, "wave", [3], {wave: "3"}, {wave: {wave: 3}}, {wave: [3]}, {wave: 1.5}, {wave: null}, {[LONG_TEXT]: 3}, {"a b": 3}, detailsOf(MOST_TEAM_SCORE_DETAILS + 1)];
        for (const details of wrong) expect(isHostedGameServerTeamScore({...REPORT, details})).toBe(false);
    });

    test("refuses anything that is no team score", () => {
        for (const wrong of [undefined, null, "teamScore", [], {...REPORT, kind: "score"}, {kind: "teamScore"}]) expect([wrong, isHostedGameServerTeamScore(wrong)]).toEqual([wrong, false]);
    });
});
