import {App, createSystems, NetworkRoles} from "../../core";
import {Leaderboards} from "../../leaderboards/leaderboards";
import {HTML_PAGE, json, neverAnswered, text, unreachable} from "../../leaderboards/leaderboardTestRig";
import type {Reply} from "../../leaderboards/leaderboardTestRig";
import {NetworkClient} from "../../network/networkClient";
import {SaveData} from "../../saveData/saveData";
import {describe, expect, test} from "../../testing/harness";
import {MemoryNetwork} from "../../testing/memoryNetwork";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {COOP_SYSTEMS} from "../coopSystems";
import {MatchRefusal} from "./matchProtocol";
import {MatchRequests} from "./matchRequests";
import {COOP_MODE, MATCHES_URL, MatchPlayer, MatchSite, NOT_OFFERED, SEAT, VERSION} from "./matchTestRig";
import {isQuickPlayOffered, QuickPlayOffer, QuickPlayState} from "./quickPlayOffer";
import {QUICK_PLAY_SYSTEMS} from "./quickPlayOfferSystem";

const SHORT_TIMEOUT_MS = 10;
const STEP_MS = 10;
const NETWORK_SEED = 7;

async function stateAfter(offer: Reply): Promise<QuickPlayState | undefined> {
    const site = new MatchSite();
    site.offer = offer;
    const {world} = await new MatchPlayer(site).settle();
    return world.resources.get(QuickPlayOffer).state;
}

describe("the quick play offer", () => {
    test("is asked for once, when the page loads", async () => {
        const site = new MatchSite(), player = new MatchPlayer(site);
        player.step();
        expect([player.world.resources.get(QuickPlayOffer).state, isQuickPlayOffered(player.world)]).toEqual([QuickPlayState.Unknown, false]);
        await player.settle();
        expect([isQuickPlayOffered(player.world), site.requests.map(({method, url}) => `${method} ${url}`)]).toEqual([true, [`GET ${MATCHES_URL}`]]);
    });

    test("is absent when the site has no matches, can't be reached or answers something else", async () => {
        for (const offer of [NOT_OFFERED, unreachable, text(HTML_PAGE), json({version: 1}), json({error: "No.", reason: MatchRefusal.Failed})]) expect(await stateAfter(offer)).toBe(QuickPlayState.Absent);
    });

    test("is absent when the site stays silent, and a search then fails", async () => {
        const site = new MatchSite();
        site.offer = neverAnswered;
        const offer = new QuickPlayOffer(MatchRequests.of(site, SHORT_TIMEOUT_MS)!, undefined);
        expect([await offer.find(COOP_MODE), await offer.join(SEAT.code), offer.state, site.posts]).toEqual([MatchRefusal.Failed, MatchRefusal.Failed, QuickPlayState.Absent, []]);
    });

    test("sends the version the page got when it loaded", async () => {
        const site = new MatchSite(), offer = new QuickPlayOffer(MatchRequests.of(site)!, undefined);
        await offer.find(COOP_MODE);
        site.offer = json({version: "newer"});
        await offer.join(SEAT.code);
        expect(site.posts).toEqual([[MATCHES_URL, {mode: COOP_MODE, version: VERSION}], [`${MATCHES_URL}/${SEAT.code}`, {version: VERSION}]]);
    });

    test("is never made without a site, on a server or in a game with co-op alone, and brings no saves or leaderboards", async () => {
        const site = new MatchSite(), withoutSite = await new MatchPlayer().settle(), withSite = await new MatchPlayer(new MatchSite()).settle();
        const worlds = ([[NetworkRoles.Server, [...COOP_SYSTEMS, ...QUICK_PLAY_SYSTEMS]], [NetworkRoles.Client, COOP_SYSTEMS]] as const).map(([roles, systems]) => {
            const world = new App({platform: new MemoryPlatform({site})}).createWorld(), network = new MemoryNetwork({seed: NETWORK_SEED});
            createSystems(world, systems, roles);
            world.resources.insert(new NetworkClient(network.clientTransport, network.now));
            for (const _frame of ["first", "second"]) world.step(STEP_MS);
            return world;
        });
        expect([withoutSite.world, ...worlds].map(({resources}) => resources.tryGet(QuickPlayOffer))).toEqual([undefined, undefined, undefined]);
        expect([withoutSite.world, withSite.world, ...worlds].flatMap(({resources}) => [resources.tryGet(SaveData), resources.tryGet(Leaderboards)]).filter(resource => resource !== undefined)).toEqual([]);
        expect(site.requests).toEqual([]);
    });
});
