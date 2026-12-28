import {describe, expect, test} from "../testing/harness";
import {connectedRig, COURSE_ONE, GEMS, json, leaderboardRig, pageOf, row, ScriptedSite, TEAM_HARD, unreachable, WAVE} from "./leaderboardTestRig";
import type {LeaderboardRig} from "./leaderboardTestRig";
import type {LeaderboardKey} from "./leaderboardSettings";
import type {LeaderboardPage} from "./onlineProtocol";
import {shownLeaderboardOf} from "./shownLeaderboard";
import type {ShownLeaderboard} from "./shownLeaderboard";

const MIA = "Mia";
const BEST_TEN = Array.from({length: 10}, (_, index) => row(index + 1, `P${index}`, 1000 + index));

async function shownAfterRefresh({world, leaderboards}: LeaderboardRig, key: LeaderboardKey = COURSE_ONE): Promise<ShownLeaderboard> {
    leaderboards.refresh(key);
    await leaderboards.settled();
    return shownLeaderboardOf(world, key);
}

async function shownPage(page: LeaderboardPage, key?: LeaderboardKey): Promise<ShownLeaderboard> {
    const site = new ScriptedSite(), rig = await connectedRig(site, MIA);
    site.list = json(page);
    return await shownAfterRefresh(rig, key);
}

function marksOf({rows}: ShownLeaderboard): readonly string[] {
    return rows.filter(({isOwn}) => isOwn).map(({place, name, followsGap}) => `${place} ${name}${followsGap ? " after a gap" : ""}`);
}

describe("the shown leaderboard", () => {
    test("marks the own row inside the list, whatever its capitals", async () => {
        const shown = await shownPage(pageOf(2, [row(1, "Tom", 1000), row(2, "MIA", 2000)], row(2, "MIA", 2000)));
        expect([shown.rows.length, marksOf(shown), shown.statusText]).toEqual([2, ["2 MIA"], ""]);
    });

    test("puts a lower own row below the best ten, with a gap unless it is the eleventh", async () => {
        expect(marksOf(await shownPage(pageOf(40, BEST_TEN, row(34, MIA, 9000))))).toEqual(["34 Mia after a gap"]);
        const next = await shownPage(pageOf(11, BEST_TEN, row(11, MIA, 9000)));
        expect([next.rows.length, marksOf(next)]).toEqual([11, ["11 Mia"]]);
    });

    test("says when it loads, is empty or can't be reached, and keeps the last rows then", async () => {
        const site = new ScriptedSite(), rig = await connectedRig(site, MIA);
        expect(shownLeaderboardOf(rig.world, COURSE_ONE).statusText).toBe("Loading...");
        expect((await shownAfterRefresh(rig)).statusText).toBe("No scores yet. Be the first.");
        site.list = json(pageOf(1, [row(1, "Tom", 1000)]));
        await shownAfterRefresh(rig);
        site.list = unreachable;
        const lost = await shownAfterRefresh(rig);
        expect([lost.rows.length, lost.statusText]).toEqual([1, "Online scores can't be reached right now."]);
    });

    test("holds the score that was not sent yet", async () => {
        const site = new ScriptedSite(), {world, leaderboards} = await connectedRig(site, MIA);
        site.post = unreachable;
        leaderboards.submit(COURSE_ONE, 5000, GEMS);
        await leaderboards.settled();
        expect(shownLeaderboardOf(world, COURSE_ONE).unsentScoreOrNone).toBe(5000);
        expect(shownLeaderboardOf((await leaderboardRig(site)).world, COURSE_ONE).unsentScoreOrNone).toBeUndefined();
    });

    test("marks every team the player is in, and adds the best one from below the list", async () => {
        const teams = ["Tom, MIA", "Ida, Miae", "mia, Ida"].map((name, index) => row(index + 1, name, 900 - index, WAVE));
        expect(marksOf(await shownPage(pageOf(3, teams, teams[0]), TEAM_HARD))).toEqual(["1 Tom, MIA", "3 mia, Ida"]);
        const others = Array.from({length: 10}, (_, index) => row(index + 1, `P${index}, Q${index}`, 900, WAVE));
        expect(marksOf(await shownPage(pageOf(40, others, row(30, "Tom, Mia", 9, WAVE)), TEAM_HARD))).toEqual(["30 Tom, Mia after a gap"]);
        expect(marksOf(await shownPage(pageOf(40, others, row(30, "Tom, Ida", 9, WAVE)), TEAM_HARD))).toEqual([]);
    });
});
