import {describe, expect, test} from "../testing/harness";
import {capturedConsole} from "../testing/consoleCapture";
import {onlinePlayerNameOf} from "../online/onlinePlayer";
import {nextTask} from "../testing/promises";
import {MemorySaveDataStore} from "../saveData/memorySaveDataStore";
import {LeaderboardListState, ScoreSendState} from "./leaderboards";
import type {Leaderboards} from "./leaderboards";
import {
    connectedRig,
    COURSE_ONE,
    COURSE_TWO,
    GEMS,
    heldReply,
    HTML_PAGE,
    json,
    leaderboardRig,
    neverAnswered,
    NO_DETAILS,
    NOT_FOUND,
    OFFER,
    OFFER_URL,
    pageOf,
    row,
    ScriptedSite,
    scoreUrl,
    TEAM_HARD,
    text,
    unreachable,
    WAVE,
    WAVES,
} from "./leaderboardTestRig";
import type {Reply} from "./leaderboardTestRig";
import {ONLINE_SCORES_DOCUMENT} from "./unsentScores";

const MIA = "Mia";
const TOO_MANY_REQUESTS = 429;
const REQUEST_TIMED_OUT = 408;
const BAD_REQUEST = 400;
const SERVER_ERROR = 500;
const SHORT_TIMEOUT_MS = 10;
const {NeedsName, Sending, Sent, NotSent, Refused} = ScoreSendState;
const {Loading, Ready, Unreachable} = LeaderboardListState;

function post(score: number, name: string = MIA): object {
    return {name, score, details: GEMS};
}

async function settledAfter(leaderboards: Leaderboards, action: () => void): Promise<void> {
    action();
    await leaderboards.settled();
}

async function storeWithUnsent(score: number): Promise<MemorySaveDataStore> {
    const store = new MemorySaveDataStore(), site = new ScriptedSite(), {leaderboards, saveData} = await connectedRig(site, MIA, store);
    site.post = unreachable;
    await settledAfter(leaderboards, () => leaderboards.submit(COURSE_ONE, score, GEMS));
    await saveData.flush();
    return store;
}

async function offeredAfter(offer: Reply, store?: MemorySaveDataStore): Promise<boolean> {
    const site = new ScriptedSite(), {leaderboards} = await leaderboardRig(site, store);
    site.offer = offer;
    await settledAfter(leaderboards, () => leaderboards.connect());
    return leaderboards.offered;
}

describe("the offer of a site", () => {
    test("is asked for at the folder above the game's, behind a path prefix too", async () => {
        const site = new ScriptedSite(), {leaderboards} = await leaderboardRig(site), before = leaderboards.revision;
        expect(leaderboards.offered).toBe(false);
        await settledAfter(leaderboards, () => {
            leaderboards.connect();
            leaderboards.connect();
        });
        expect([leaderboards.offered, leaderboards.revision > before, site.lines]).toEqual([true, true, [`GET ${OFFER_URL}`]]);
        const atRoot = new ScriptedSite("https://games.example/my%20game/"), other = (await leaderboardRig(atRoot)).leaderboards;
        await settledAfter(other, () => other.connect());
        expect(atRoot.lines).toEqual(["GET https://games.example/__online/my%20game"]);
    });

    test("is no for anything else that answers, and is then not asked for again", async () => {
        for (const offer of [json({...OFFER, leaderboards: false}), text(HTML_PAGE), text(HTML_PAGE, NOT_FOUND), json(OFFER, NOT_FOUND)]) expect(await offeredAfter(offer)).toBe(false);
        const site = new ScriptedSite(), store = new MemorySaveDataStore(), {leaderboards, saveData} = await leaderboardRig(site, store);
        site.offer = text(HTML_PAGE);
        await settledAfter(leaderboards, () => leaderboards.connect());
        await settledAfter(leaderboards, () => {
            leaderboards.connect();
            leaderboards.submit(COURSE_ONE, 5000, GEMS);
            leaderboards.refresh(COURSE_ONE);
        });
        await saveData.flush();
        expect([leaderboards.rename(MIA), leaderboards.sentScoreOf(COURSE_ONE), leaderboards.unsentScoreOf(COURSE_ONE), site.lines.length, store.texts.size]).toEqual([false, undefined, undefined, 1, 0]);
    });

    test("is remembered when the site cannot be reached, until something else answers", async () => {
        const store = await storeWithUnsent(5000);
        expect([await offeredAfter(unreachable), await offeredAfter(unreachable, store)]).toEqual([false, true]);
        expect([await offeredAfter(text(HTML_PAGE), store), await offeredAfter(unreachable, store)]).toEqual([false, false]);
    });

    test("is asked for again on the next occasion while only remembered", async () => {
        const store = await storeWithUnsent(5000), site = new ScriptedSite(), {leaderboards} = await leaderboardRig(site, store);
        site.offer = unreachable;
        await settledAfter(leaderboards, () => leaderboards.refresh(COURSE_ONE));
        expect([leaderboards.listOf(COURSE_ONE).state, leaderboards.listOf(COURSE_TWO).state, site.lines]).toEqual([Unreachable, Unreachable, [`GET ${OFFER_URL}`]]);
        site.offer = json(OFFER);
        await settledAfter(leaderboards, () => leaderboards.refresh(COURSE_TWO));
        expect([leaderboards.listOf(COURSE_TWO).state, site.lines.slice(1)]).toEqual([Ready, [`GET ${OFFER_URL}`, `GET ${scoreUrl(COURSE_TWO, "?name=Mia")}`, `POST ${scoreUrl(COURSE_ONE)}`]]);
    });

    test("a page without a site, or with no game folder, asks and saves nothing", async () => {
        const atRoot = new ScriptedSite("https://games.example/");
        for (const site of [undefined, atRoot]) {
            const store = new MemorySaveDataStore(), {leaderboards, saveData} = await leaderboardRig(site, store);
            leaderboards.connect();
            leaderboards.submit(COURSE_ONE, 5000, GEMS);
            leaderboards.refresh(COURSE_ONE);
            expect(leaderboards.rename(MIA)).toBe(false);
            await leaderboards.settled();
            await saveData.flush();
            expect([leaderboards.offered, leaderboards.playerName, leaderboards.revision, store.texts.size]).toEqual([false, "", 0, 0]);
        }
        expect(atRoot.requests).toEqual([]);
    });
});

describe("submitted scores", () => {
    test("one from before the offer is sent once the site offers, and dropped when it does not", async () => {
        const held = heldReply(), site = new ScriptedSite(), {leaderboards} = await leaderboardRig(site);
        site.offer = held.reply;
        leaderboards.rename(MIA);
        leaderboards.submit(COURSE_ONE, 5000, GEMS);
        await nextTask();
        expect([leaderboards.sentScoreOf(COURSE_ONE), site.posts]).toEqual([{state: Sending, score: 5000}, []]);
        held.release(json(OFFER));
        await leaderboards.settled();
        expect([leaderboards.sentScoreOf(COURSE_ONE), leaderboards.unsentScoreOf(COURSE_ONE), site.posts]).toEqual([{state: Sent, score: 5000}, undefined, [post(5000)]]);

        const plain = new ScriptedSite(), dropped = (await leaderboardRig(plain)).leaderboards;
        plain.offer = text(HTML_PAGE);
        dropped.rename(MIA);
        await settledAfter(dropped, () => dropped.submit(COURSE_ONE, 5000, GEMS));
        expect([dropped.sentScoreOf(COURSE_ONE), dropped.unsentScoreOf(COURSE_ONE), plain.posts]).toEqual([undefined, undefined, []]);
    });

    test("wait for a name, which is filled in later and saved", async () => {
        const store = new MemorySaveDataStore(), site = new ScriptedSite(), {leaderboards, saveData} = await leaderboardRig(site, store);
        await settledAfter(leaderboards, () => leaderboards.connect());
        await settledAfter(leaderboards, () => leaderboards.submit(COURSE_ONE, 5000, GEMS));
        expect([leaderboards.sentScoreOf(COURSE_ONE)?.state, leaderboards.unsentScoreOf(COURSE_ONE)?.name, site.posts, leaderboards.rename("..."), leaderboards.playerName]).toEqual([NeedsName, "", [], false, ""]);
        let renamed = false;
        await settledAfter(leaderboards, () => renamed = leaderboards.rename(" Mia "));
        await saveData.flush();
        expect([renamed, leaderboards.sentScoreOf(COURSE_ONE)?.state, site.posts]).toEqual([true, Sent, [post(5000)]]);
        expect((await leaderboardRig(site, store)).leaderboards.playerName).toBe(MIA);
    });

    test("go out as JSON that outlives the page, and nothing is cached", async () => {
        const site = new ScriptedSite(), {leaderboards} = await connectedRig(site, "Zoë B");
        leaderboards.refresh(COURSE_ONE);
        await settledAfter(leaderboards, () => leaderboards.submit(COURSE_ONE, 5000, GEMS));
        const [offer, list, sent] = site.requests;
        expect([offer.init.cache, list.init.cache, sent.init.cache, sent.init.keepalive, sent.init.headers]).toEqual(["no-store", "no-store", "no-store", true, {"Content-Type": "application/json"}]);
        expect(list.url).toBe(scoreUrl(COURSE_ONE, "?name=Zo%C3%AB+B"));
    });

    test("only the best of a board is kept, under its own name, until the next world sends it", async () => {
        const store = new MemorySaveDataStore(), site = new ScriptedSite(), {leaderboards, saveData} = await connectedRig(site, MIA, store);
        site.post = unreachable;
        for (const score of [5000, 4000, 6000]) await settledAfter(leaderboards, () => leaderboards.submit(COURSE_ONE, score, GEMS));
        for (const score of [7, 9, 8]) await settledAfter(leaderboards, () => leaderboards.submit(WAVES, score, NO_DETAILS));
        await settledAfter(leaderboards, () => leaderboards.rename("Bo"));
        expect([leaderboards.sentScoreOf(COURSE_ONE), leaderboards.unsentScoreOf(COURSE_ONE)?.score, leaderboards.unsentScoreOf(WAVES)?.score]).toEqual([{state: NotSent, score: 6000}, 4000, 9]);
        await saveData.flush();

        const later = new ScriptedSite(), next = await leaderboardRig(later, store);
        await settledAfter(next.leaderboards, () => next.leaderboards.connect());
        await next.saveData.flush();
        expect([later.posts, next.leaderboards.sentScoreOf(COURSE_ONE)]).toEqual([[post(4000), {name: MIA, score: 9, details: {}}], undefined]);
        expect((await leaderboardRig(later, store)).leaderboards.unsentScoreOf(COURSE_ONE)).toBeUndefined();
    });

    test("a better one made while another is under way is sent after it", async () => {
        const held = heldReply(), site = new ScriptedSite(), {leaderboards} = await connectedRig(site, MIA);
        site.post = held.reply;
        leaderboards.submit(COURSE_ONE, 5000, GEMS);
        await nextTask();
        leaderboards.submit(COURSE_ONE, 4000, GEMS);
        await nextTask();
        expect(site.posts).toEqual([post(5000)]);
        site.post = json(pageOf(1, [], row(1, MIA, 4000)));
        held.release(json(pageOf(1, [], row(1, MIA, 5000))));
        await leaderboards.settled();
        expect([site.posts, leaderboards.sentScoreOf(COURSE_ONE), leaderboards.unsentScoreOf(COURSE_ONE), leaderboards.listOf(COURSE_ONE).page?.own?.score]).toEqual([[post(5000), post(4000)], {state: Sent, score: 4000}, undefined, 4000]);
    });

    test("a refusal drops one and the next is still sent; any other failure keeps them and stops", async () => {
        const store = await storeWithUnsent(5000);
        for (const failure of [json({error: "Slow down"}, TOO_MANY_REQUESTS), json({}, REQUEST_TIMED_OUT), json({}, SERVER_ERROR), text(HTML_PAGE), json({count: 1}), unreachable]) {
            const site = new ScriptedSite(), {leaderboards} = await leaderboardRig(site, store);
            site.post = failure;
            await settledAfter(leaderboards, () => leaderboards.submit(WAVES, 7, NO_DETAILS));
            expect([site.posts.length, leaderboards.sentScoreOf(WAVES)?.state, leaderboards.unsentScoreOf(COURSE_ONE)?.score]).toEqual([1, NotSent, 5000]);
        }
        const site = new ScriptedSite(), {leaderboards} = await leaderboardRig(site, store);
        site.post = json({error: "No"}, BAD_REQUEST);
        await settledAfter(leaderboards, () => leaderboards.submit(WAVES, 7, NO_DETAILS));
        expect([site.posts.length, leaderboards.sentScoreOf(WAVES)?.state, leaderboards.unsentScoreOf(COURSE_ONE), leaderboards.unsentScoreOf(WAVES)]).toEqual([2, Refused, undefined, undefined]);
    });

    test("kept ones of boards that are gone, or outside the limits, are dropped", async () => {
        const store = new MemorySaveDataStore(), {saveData} = await leaderboardRig(undefined, store), kept = {name: MIA, score: 5000, details: GEMS};
        saveData.save(ONLINE_SCORES_DOCUMENT, {playerName: MIA, offered: true, unsent: new Map([["times/course-1", {...kept, score: 1}], ["times/course-9", kept], ["times/course-2", kept]])});
        await saveData.flush();
        const site = new ScriptedSite(), {leaderboards} = await leaderboardRig(site, store);
        await settledAfter(leaderboards, () => leaderboards.connect());
        expect(site.lines).toEqual([`GET ${OFFER_URL}`, `POST ${scoreUrl(COURSE_TWO)}`]);
    });

    test("a score outside the limits of its board is not sent and takes the earlier one off the results", async () => {
        const site = new ScriptedSite(), {leaderboards} = await connectedRig(site, "Mia");
        await settledAfter(leaderboards, () => leaderboards.submit(COURSE_ONE, 5000, GEMS));
        expect(leaderboards.sentScoreOf(COURSE_ONE)?.score).toBe(5000);
        for (const [score, gems] of [[1, 2], [99_999, 2], [5000, 9], [5000.5, 2]] as const) await settledAfter(leaderboards, () => leaderboards.submit(COURSE_ONE, score, {gems}));
        expect([leaderboards.sentScoreOf(COURSE_ONE), leaderboards.unsentScoreOf(COURSE_ONE), site.posts.length]).toEqual([undefined, undefined, 1]);
    });

    test("an undeclared board and details that are not the board's throw, naming the board", async () => {
        const {leaderboards} = await leaderboardRig(new ScriptedSite()), unknown = {group: "times", board: "course-9"};
        for (const use of [() => leaderboards.submit(unknown, 5000, GEMS), () => leaderboards.refresh(unknown), () => leaderboards.listOf(unknown), () => leaderboards.sentScoreOf(unknown), () => leaderboards.unsentScoreOf(unknown)]) expect(use).toThrow("times/course-9");
        expect(() => leaderboards.submit(COURSE_ONE, 5000, NO_DETAILS)).toThrow("times/course-1");
    });
});

describe("the boards of teams", () => {
    test("take no score of a page, now or kept from before", async () => {
        const store = new MemorySaveDataStore(), {saveData} = await leaderboardRig(undefined, store);
        saveData.save(ONLINE_SCORES_DOCUMENT, {playerName: MIA, offered: true, unsent: new Map([["teams/hard", {name: MIA, score: 700, details: WAVE}]])});
        await saveData.flush();
        const site = new ScriptedSite(), {leaderboards} = await leaderboardRig(site, store);
        await settledAfter(leaderboards, () => leaderboards.connect());
        expect(() => leaderboards.submit(TEAM_HARD, 700, WAVE)).toThrow(`"teams/hard" is for teams`);
        expect([site.posts, leaderboards.sentScoreOf(TEAM_HARD), leaderboards.unsentScoreOf(TEAM_HARD)]).toEqual([[], undefined, undefined]);
    });

    test("have an own row while the player is in its team", async () => {
        const site = new ScriptedSite(), {leaderboards} = await connectedRig(site, MIA), own = row(1, "Bo, mia", 700, WAVE);
        site.list = json(pageOf(1, [own], own));
        await settledAfter(leaderboards, () => leaderboards.refresh(TEAM_HARD));
        expect(leaderboards.listOf(TEAM_HARD).page?.own).toEqual(own);
        await settledAfter(leaderboards, () => leaderboards.rename("Al"));
        expect(leaderboards.listOf(TEAM_HARD).page?.own).toBeUndefined();
    });
});

describe("the player's name", () => {
    test("is shared with the rest of the page, from the save data and after each change", async () => {
        const store = new MemorySaveDataStore(), first = await leaderboardRig(new ScriptedSite(), store);
        expect(onlinePlayerNameOf(first.world)).toBeUndefined();
        await settledAfter(first.leaderboards, () => first.leaderboards.connect());
        await settledAfter(first.leaderboards, () => first.leaderboards.rename(" Mia "));
        expect([first.leaderboards.rename("..."), onlinePlayerNameOf(first.world)]).toEqual([false, MIA]);
        await first.saveData.flush();
        expect(onlinePlayerNameOf((await leaderboardRig(new ScriptedSite(), store)).world)).toBe(MIA);
    });
});

describe("lists", () => {
    const FIRST_PAGE = pageOf(2, [row(1, "Bo", 3000), row(2, MIA, 5000)], row(2, MIA, 5000));
    const NEWER_PAGE = pageOf(2, [row(1, MIA, 2000), row(2, "Bo", 3000)], row(1, MIA, 2000));

    test("two refreshes make one request, and the last page stays while loading and when unreachable", async () => {
        const site = new ScriptedSite(), {leaderboards} = await connectedRig(site, MIA), {length} = site.requests;
        site.list = json(FIRST_PAGE);
        leaderboards.refresh(COURSE_ONE);
        leaderboards.refresh(COURSE_ONE);
        expect(leaderboards.listOf(COURSE_ONE)).toEqual({state: Loading, page: undefined});
        await leaderboards.settled();
        expect([site.requests.length - length, leaderboards.listOf(COURSE_ONE)]).toEqual([1, {state: Ready, page: FIRST_PAGE}]);
        for (const failure of [unreachable, json({}, SERVER_ERROR), text(HTML_PAGE)]) {
            site.list = failure;
            leaderboards.refresh(COURSE_ONE);
            expect(leaderboards.listOf(COURSE_ONE)).toEqual({state: Loading, page: FIRST_PAGE});
            await leaderboards.settled();
            expect(leaderboards.listOf(COURSE_ONE)).toEqual({state: Unreachable, page: FIRST_PAGE});
        }
    });

    test("an older list does not replace the page a sent score brought", async () => {
        const held = heldReply(), site = new ScriptedSite(), {leaderboards} = await connectedRig(site, MIA);
        site.list = held.reply;
        site.post = json(NEWER_PAGE);
        leaderboards.refresh(COURSE_ONE);
        leaderboards.submit(COURSE_ONE, 2000, GEMS);
        await nextTask();
        expect(leaderboards.listOf(COURSE_ONE)).toEqual({state: Ready, page: NEWER_PAGE});
        held.release(json(FIRST_PAGE));
        await leaderboards.settled();
        expect(leaderboards.listOf(COURSE_ONE)).toEqual({state: Ready, page: NEWER_PAGE});
    });

    test("a score sent under a former name does not show that player's row as the own one", async () => {
        const site = new ScriptedSite(), {leaderboards} = await leaderboardRig(site, await storeWithUnsent(5000));
        const held = heldReply();
        site.offer = held.reply;
        leaderboards.rename("Bo");
        site.post = json(pageOf(2, FIRST_PAGE.rows, row(2, MIA, 5000)));
        site.list = json(pageOf(2, FIRST_PAGE.rows, row(1, "Bo", 3000)));
        held.release(json(OFFER));
        await leaderboards.settled();
        expect([site.posts, leaderboards.listOf(COURSE_ONE).page?.own?.name]).toEqual([[post(5000)], "Bo"]);
        leaderboards.rename("Al");
        expect(leaderboards.listOf(COURSE_ONE).page?.own).toBeUndefined();
        await leaderboards.settled();
    });
});

describe("requests without an answer", () => {
    test("end after the time limit, are aborted, and log nothing", async () => {
        const store = await storeWithUnsent(5000), captured = await capturedConsole(async () => {
            const site = new ScriptedSite(), {leaderboards} = await leaderboardRig(site, store, SHORT_TIMEOUT_MS);
            site.list = neverAnswered;
            site.post = neverAnswered;
            await settledAfter(leaderboards, () => leaderboards.refresh(COURSE_ONE));
            expect([leaderboards.listOf(COURSE_ONE).state, leaderboards.unsentScoreOf(COURSE_ONE)?.score]).toEqual([Unreachable, 5000]);
            expect(site.requests.map(({init}) => init.signal?.aborted)).toEqual([false, true, true]);
            site.offer = neverAnswered;
            const later = (await leaderboardRig(site, store, SHORT_TIMEOUT_MS)).leaderboards;
            await settledAfter(later, () => later.connect());
            expect(later.offered).toBe(true);
        });
        expect([captured.logs, captured.warnings, captured.errors]).toEqual([[], [], []]);
    });
});
