import {describe, expect, test} from "../testing/harness";
import {boardResultOf, ordinalText, scoreLineText, scoreResultOf, teamResultOf} from "./leaderboardTexts";
import {leaderboardSettingsOf} from "./leaderboardSettings";
import {connectedRig, COURSE_ONE, GEMS, heldReply, json, leaderboardRig, pageOf, row, ScriptedSite, TEAM_HARD, unreachable, WAVE} from "./leaderboardTestRig";
import type {Reply} from "./leaderboardTestRig";

const MIA = "Mia";
const BAD_REQUEST = 400;

async function lineAfter(post: Reply): Promise<string> {
    const site = new ScriptedSite(), {world, leaderboards} = await connectedRig(site, MIA);
    site.post = post;
    leaderboards.submit(COURSE_ONE, 5000, GEMS);
    await leaderboards.settled();
    return scoreLineText(world, COURSE_ONE);
}

describe("leaderboard texts", () => {
    test("ordinals", () => {
        expect([1, 2, 3, 4, 10, 11, 12, 13, 20, 21, 22, 101, 111, 113, 123].map(ordinalText))
            .toEqual(["1st", "2nd", "3rd", "4th", "10th", "11th", "12th", "13th", "20th", "21st", "22nd", "101st", "111th", "113th", "123rd"]);
    });

    test("the line of a sent score tells its place, the better own one, or that it is outside the list", async () => {
        expect(await lineAfter(json(pageOf(40, [], row(12, MIA, 5000))))).toBe("Online: 12th of 40");
        expect(await lineAfter(json(pageOf(40, [], row(3, MIA, 4000))))).toBe("Online: your best is 3rd of 40");
        expect(await lineAfter(json(pageOf(100, [])))).toBe("Online: outside the best 100");
    });

    test("the line of an unsent score says why, and a refused one has none", async () => {
        expect(await lineAfter(unreachable)).toBe("Online scores can't be reached right now. Not sent yet");
        expect(await lineAfter(json({error: "No"}, BAD_REQUEST))).toBe("");
    });

    test("the line asks for a name, then waits for the answer", async () => {
        const site = new ScriptedSite(), {world, leaderboards} = await leaderboardRig(site), held = heldReply();
        leaderboards.submit(COURSE_ONE, 5000, GEMS);
        expect(scoreLineText(world, COURSE_ONE)).toBe("");
        await leaderboards.settled();
        expect(scoreLineText(world, COURSE_ONE)).toBe("Enter a name to share this score");
        site.post = held.reply;
        leaderboards.rename(MIA);
        expect(scoreLineText(world, COURSE_ONE)).toBe("Loading...");
        held.release(json(pageOf(1, [], row(1, MIA, 5000))));
        await leaderboards.settled();
        expect(scoreLineText(world, COURSE_ONE)).toBe("Online: 1st of 1");
    });

    test("there is no line without a submitted score or without a site", async () => {
        const offered = await connectedRig(new ScriptedSite(), MIA), alone = await leaderboardRig(undefined);
        alone.leaderboards.submit(COURSE_ONE, 5000, GEMS);
        expect([offered, alone].map(({world}) => scoreLineText(world, COURSE_ONE))).toEqual(["", ""]);
    });

    test("the result has the line or needs a name, never both, and nothing without a site", async () => {
        const site = new ScriptedSite(), {world, leaderboards} = await leaderboardRig(site), alone = await leaderboardRig(undefined);
        leaderboards.submit(COURSE_ONE, 5000, GEMS);
        alone.leaderboards.submit(COURSE_ONE, 5000, GEMS);
        await leaderboards.settled();
        expect(scoreResultOf(world, COURSE_ONE)).toEqual({lineText: "", needsName: true});
        expect(scoreResultOf(alone.world, COURSE_ONE)).toEqual({lineText: "", needsName: false});
        site.post = json(pageOf(1, [], row(1, MIA, 5000)));
        leaderboards.rename(MIA);
        await leaderboards.settled();
        expect(scoreResultOf(world, COURSE_ONE)).toEqual({lineText: "Online: 1st of 1", needsName: false});
    });

    test("the result of a team waits for the list, then tells the place of the player's best team", async () => {
        const site = new ScriptedSite(), {world, leaderboards} = await connectedRig(site, MIA);
        for (const [list, lineText] of [
            [json(pageOf(40, [], row(12, "Tom, Mia", 700, WAVE))), "Online: your best team is 12th of 40"],
            [json(pageOf(40, [])), ""],
            [unreachable, "Online scores can't be reached right now."],
        ] as const) {
            site.list = list;
            leaderboards.refresh(TEAM_HARD);
            expect(teamResultOf(world, TEAM_HARD)).toEqual({lineText: "Loading...", needsName: false});
            await leaderboards.settled();
            expect(teamResultOf(world, TEAM_HARD)).toEqual({lineText, needsName: false});
        }
        expect(site.posts).toEqual([]);
    });

    test("the result of a team asks a player without a name for one, and is nothing without a site", async () => {
        const site = new ScriptedSite(), {world, leaderboards} = await leaderboardRig(site), alone = await leaderboardRig(undefined);
        expect(teamResultOf(world, TEAM_HARD)).toEqual({lineText: "", needsName: false});
        leaderboards.refresh(TEAM_HARD);
        await leaderboards.settled();
        expect([world, alone.world].map(each => teamResultOf(each, TEAM_HARD))).toEqual([{lineText: "", needsName: true}, {lineText: "", needsName: false}]);
        leaderboards.rename(MIA);
        await leaderboards.settled();
        expect(teamResultOf(world, TEAM_HARD)).toEqual({lineText: "", needsName: false});
    });

    test("the result of a board is the player's or the team's, with the words of its name button", async () => {
        const site = new ScriptedSite(), {world, leaderboards} = await leaderboardRig(site), settings = leaderboardSettingsOf(world);
        leaderboards.submit(COURSE_ONE, 5000, GEMS);
        await leaderboards.settled();
        expect(boardResultOf(world, COURSE_ONE)).toEqual({...scoreResultOf(world, COURSE_ONE), nameButtonText: settings.needsName});
        expect(boardResultOf(world, TEAM_HARD)).toEqual({...teamResultOf(world, TEAM_HARD), nameButtonText: settings.teamNeedsName});
        expect(boardResultOf(world, undefined)).toEqual({lineText: "", needsName: false, nameButtonText: ""});
    });
});
