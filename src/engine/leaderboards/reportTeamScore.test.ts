import {World} from "../core/world";
import {OnlinePlayer} from "../online/onlinePlayer";
import type {PlatformMatchHost, TeamScoreReport} from "../platform/platform";
import {SaveData} from "../saveData/saveData";
import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {Leaderboards} from "./leaderboards";
import {COURSE_ONE, GEMS, TEAM_HARD, testLeaderboardSettings, WAVE} from "./leaderboardTestRig";
import {reportTeamScore} from "./reportTeamScore";

const UNKNOWN = {group: "teams", board: "nightmare"};

interface MatchServer {
    readonly world: World;
    readonly reports: readonly TeamScoreReport[];
}

function serverWith(matchHost: PlatformMatchHost | undefined): World {
    const world = new World({platform: Object.assign(new MemoryPlatform(), {matchHost})});
    world.resources.insert(testLeaderboardSettings());
    return world;
}

function matchServer(): MatchServer {
    const reports: TeamScoreReport[] = [];
    return {world: serverWith({reportTeamScore: report => reports.push(report)}), reports};
}

describe("reportTeamScore", () => {
    test("hands the score to the match, without save data or the page's leaderboards", () => {
        const {world, reports} = matchServer(), details = {...WAVE};
        reportTeamScore(world, TEAM_HARD, 700, details);
        details.wave = 1;
        expect(reports).toEqual([{group: "teams", board: "hard", score: 700, details: WAVE}]);
        expect([SaveData, Leaderboards, OnlinePlayer].map(resource => world.resources.tryGet<object>(resource))).toEqual([undefined, undefined, undefined]);
    });

    test("keeps a score outside the limits of its board to itself", () => {
        const {world, reports} = matchServer();
        for (const [score, wave] of [[0, 3], [1001, 3], [5.5, 3], [Number.NaN, 3], [700, -1], [700, 51]] as const) reportTeamScore(world, TEAM_HARD, score, {wave});
        expect(reports).toEqual([]);
    });

    test("throws for an undeclared board, a player's board and details that are not the board's", () => {
        const {world, reports} = matchServer();
        expect(() => reportTeamScore(world, UNKNOWN, 700, WAVE)).toThrow("teams/nightmare");
        expect(() => reportTeamScore(world, COURSE_ONE, 5000, GEMS)).toThrow(`"times/course-1" is for single players`);
        expect(() => reportTeamScore(world, TEAM_HARD, 700, GEMS)).toThrow(`the details "wave", not "gems"`);
        expect(reports).toEqual([]);
    });

    test("does nothing on a server that no match started", () => {
        const world = serverWith(undefined);
        reportTeamScore(world, TEAM_HARD, 700, WAVE);
        expect(world.resources.tryGet(Leaderboards)).toBeUndefined();
    });
});
