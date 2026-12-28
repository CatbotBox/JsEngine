import {describe, expect, test} from "../testing/harness";
import {isInTeam, MOST_TEAM_PLAYERS, teamKeyOf, teamNameFrom, teamNameOf} from "./teamName";

const HUNDRED_NAMES = Array.from({length: 100}, (_, index) => `P${index}`);

describe("team names", () => {
    test("hold the players in their order, each once, without those who have no name", () => {
        expect(teamNameOf(["Tom", "Mia", "Zoë B"])).toBe("Tom, Mia, Zoë B");
        expect(teamNameOf(["Tom", undefined, "tom", "Mia", "..."])).toBe("Tom, Mia");
        expect(teamNameOf(["Mia", undefined])).toBe("Mia");
    });

    test("need two players and at least one name", () => {
        expect([[], ["Mia"], [undefined, undefined], ["...", ""]].map(teamNameOf)).toEqual([undefined, undefined, undefined, undefined]);
    });

    test("are cleaned like the name of one player, so that no name adds players or markup", () => {
        expect(teamNameOf(["Mia, Tom", "<b>Ida</b>"])).toBe("Mia Tom, bIdab");
        expect(teamNameFrom("<i>Mia</i>,\n Tom ,,")).toBe("iMiai, Tom");
    });

    test("have at most as many players as a match", () => {
        expect(teamNameOf(HUNDRED_NAMES)).toBe("P0, P1, P2, P3");
        expect(teamNameFrom(HUNDRED_NAMES.slice(0, MOST_TEAM_PLAYERS).join(", "))).toBe("P0, P1, P2, P3");
        expect([HUNDRED_NAMES.join(","), "a,b,c,d,e", "", " , ", "..."].map(teamNameFrom)).toEqual([undefined, undefined, undefined, undefined, undefined]);
    });

    test("are the same team in any order and letter case", () => {
        expect(teamKeyOf("Tom, Mia")).toBe(teamKeyOf("MIA,tom"));
        expect(teamKeyOf("Tom, Mia") === teamKeyOf("Tom, Mia, Ida")).toBe(false);
    });

    test("tell who is in the team by whole names", () => {
        expect(["mia", "TOM", "Mi", "ia", "Mia T", ""].map(name => isInTeam("Tom, Mia", name))).toEqual([true, true, false, false, false, false]);
    });
});
