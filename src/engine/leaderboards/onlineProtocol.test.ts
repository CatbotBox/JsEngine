import {describe, expect, test} from "../testing/harness";
import {leaderboardPageFrom, leaderboardPath, onlineOfferFrom, onlineOfferPath, scoreSubmissionFrom, SHOWN_LEADERBOARD_ROWS, teamSubmissionFrom} from "./onlineProtocol";
import {COURSE_ONE, OFFER, row, testLeaderboardSettings, WAVE} from "./leaderboardTestRig";

const [TIMES, , TEAMS] = testLeaderboardSettings().groups;
const TEAM_SCORE = {score: 700, details: WAVE};
const VALID = {name: "Mia", score: 5000, details: {gems: 2}};

function refused(...submissions: readonly unknown[]): void {
    expect(submissions.map(submission => scoreSubmissionFrom(submission, TIMES))).toEqual(submissions.map(() => undefined));
}

describe("the online protocol", () => {
    test("names the paths of a game", () => {
        expect([onlineOfferPath("marble"), leaderboardPath("marble", COURSE_ONE)]).toEqual(["__online/marble", "__online/marble/scores/times/course-1"]);
    });

    test("takes only an offer of its own format and version", () => {
        expect(onlineOfferFrom(OFFER)).toEqual(OFFER);
        const others = [undefined, null, "yes", [], {}, {...OFFER, format: "other"}, {...OFFER, version: 2}, {...OFFER, leaderboards: "true"}];
        expect(others.map(onlineOfferFrom)).toEqual(others.map(() => undefined));
    });

    test("takes a score within the group's limits, with its name cleaned", () => {
        expect(scoreSubmissionFrom({...VALID, name: " <Mia> "}, TIMES)).toEqual(VALID);
        for (const score of [TIMES.min, TIMES.max]) expect(scoreSubmissionFrom({...VALID, score}, TIMES)?.score).toBe(score);
    });

    test("refuses wrong types, names and scores", () => {
        refused(undefined, null, [], "Mia", {...VALID, name: 5}, {...VALID, name: "..."}, {...VALID, details: undefined}, {...VALID, details: []});
        refused(...["5000", Number.NaN, Infinity, 5000.5, -1, TIMES.min - 1, TIMES.max + 1, null].map(score => ({...VALID, score})));
    });

    test("refuses missing, unknown and wrong details", () => {
        refused(...[{}, {gems: 2, coins: 1}, {coins: 1}, {gems: "2"}, {gems: 1.5}, {gems: -1}, {gems: 6}, {gems: Number.NaN}].map(details => ({...VALID, details})));
        refused(JSON.parse(`{"name": "Mia", "score": 5000, "details": {"__proto__": 2}}`), JSON.parse(`{"name": "Mia", "score": 5000, "details": {"gems": 2, "__proto__": 2}}`));
    });

    test("drops the rows of a page that do not fit, and shows at most ten", () => {
        const good = row(1, "Mia", 5000), bad = [row(2, "...", 5000), row(0, "Bo", 5000), row(3, "Bo", 1), {name: "Bo"}, null];
        expect(leaderboardPageFrom({count: 9, rows: [good, ...bad], own: row(4, "!", 5000)}, TIMES)).toEqual({count: 9, rows: [good], own: undefined});
        const many = Array.from({length: SHOWN_LEADERBOARD_ROWS + 1}, (_, index) => row(index + 1, "Mia", 5000));
        expect(leaderboardPageFrom({count: many.length, rows: many}, TIMES)?.rows.length).toBe(SHOWN_LEADERBOARD_ROWS);
    });

    test("refuses a page without a count or rows", () => {
        const others = [undefined, [], {rows: []}, {count: -1, rows: []}, {count: 1.5, rows: []}, {count: 1}, {count: 1, rows: {}}];
        expect(others.map(page => leaderboardPageFrom(page, TIMES))).toEqual(others.map(() => undefined));
    });

    test("takes a team's score with the names of its players, on a team's board only", () => {
        const report = {...TEAM_SCORE, name: "Eve", group: "teams"};
        expect(teamSubmissionFrom(report, TEAMS, ["Tom", "<Mia>"])).toEqual({name: "Tom, Mia", ...TEAM_SCORE});
        expect([teamSubmissionFrom(report, TEAMS, ["Tom"]), teamSubmissionFrom(report, TEAMS, [undefined, undefined]), teamSubmissionFrom(VALID, TIMES, ["Tom", "Mia"])]).toEqual([undefined, undefined, undefined]);
        const wrong = [undefined, null, [], {}, {...TEAM_SCORE, score: 0}, {...TEAM_SCORE, score: 1001}, {...TEAM_SCORE, score: "700"}, {...TEAM_SCORE, details: {}}, {...TEAM_SCORE, details: {wave: 51}}];
        expect(wrong.map(data => teamSubmissionFrom(data, TEAMS, ["Tom", "Mia"]))).toEqual(wrong.map(() => undefined));
    });

    test("takes no page's score for a team's board", () => {
        expect(["Mia", "Mia, Tom"].map(name => scoreSubmissionFrom({name, ...TEAM_SCORE}, TEAMS))).toEqual([undefined, undefined]);
        expect(scoreSubmissionFrom({...VALID, name: "Mia, Tom"}, TIMES)?.name).toBe("Mia Tom");
    });

    test("reads the rows of teams by their players, and a team in a player's list as one name", () => {
        const names = ["Tom, Mia", "<b>Al</b>,Bo", "a,b,c,d,e", Array.from({length: 100}, (_, index) => `P${index}`).join(","), " , "];
        const rows = names.map((name, index) => row(index + 1, name, 700, WAVE));
        expect(leaderboardPageFrom({count: 5, rows, own: rows[0]}, TEAMS)).toEqual({count: 5, rows: [rows[0], {...rows[1], name: "bAlb, Bo"}], own: rows[0]});
        expect(leaderboardPageFrom({count: 1, rows: [row(1, "Tom, Mia", 5000)]}, TIMES)?.rows[0].name).toBe("Tom Mia");
    });
});
