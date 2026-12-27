import {describe, expect, test} from "../testing/harness";
import {connectedRig, COURSE_ONE, COURSE_TWO, scoreUrl, ScriptedSite} from "./leaderboardTestRig";
import {REFRESH_REST_MS, RestedRefresh} from "./restedRefresh";

const PLAYER_QUERY = "?name=Mia";
const HALF_REST_MS = REFRESH_REST_MS / 2;

interface RestedRig {
    readonly loading: RestedRefresh;
    readonly step: (deltaTimeMs: number) => void;
    readonly loaded: () => readonly string[];
    readonly now: () => void;
}

async function restedRig(): Promise<RestedRig> {
    const site = new ScriptedSite(), {world} = await connectedRig(site, "Mia"), loading = new RestedRefresh();
    return {
        loading,
        step: deltaTimeMs => {
            world.step(deltaTimeMs);
            loading.update(world);
        },
        loaded: () => site.requests.map(({url}) => url).filter(url => url.endsWith(PLAYER_QUERY)),
        now: () => loading.now(world, COURSE_ONE),
    };
}

describe("RestedRefresh", () => {
    test("loads only the list that was chosen last, once it rested", async () => {
        const {loading, step, loaded} = await restedRig();
        loading.afterRest(COURSE_ONE);
        step(HALF_REST_MS);
        loading.afterRest(COURSE_TWO);
        step(HALF_REST_MS);
        expect(loaded()).toEqual([]);
        step(HALF_REST_MS);
        step(REFRESH_REST_MS);
        expect(loaded()).toEqual([scoreUrl(COURSE_TWO, PLAYER_QUERY)]);
    });

    test("loading now or cancelling drops the one that waits", async () => {
        const {loading, step, loaded, now} = await restedRig();
        loading.afterRest(COURSE_TWO);
        now();
        step(REFRESH_REST_MS);
        loading.afterRest(COURSE_TWO);
        loading.cancel();
        step(REFRESH_REST_MS);
        expect(loaded()).toEqual([scoreUrl(COURSE_ONE, PLAYER_QUERY)]);
    });
});
