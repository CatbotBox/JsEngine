import {World} from "../core/world";
import {MemorySaveDataStore} from "../saveData/memorySaveDataStore";
import {SaveData} from "../saveData/saveData";
import {OnlinePlayer} from "../online/onlinePlayer";
import type {PlatformSite} from "../platform/platform";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {Leaderboards} from "./leaderboards";
import {LeaderboardBest, LeaderboardGroup, LeaderboardPlayers, LeaderboardSettings} from "./leaderboardSettings";
import type {LeaderboardKey} from "./leaderboardSettings";
import {ONLINE_FORMAT, ONLINE_VERSION} from "./onlineProtocol";
import type {LeaderboardPage, LeaderboardRow, OnlineOffer, ScoreDetails} from "./onlineProtocol";

export const FOLDER_URL = "https://games.example/play/marble/";
export const OFFER_URL = "https://games.example/play/__online/marble";
export const COURSE_ONE: LeaderboardKey = {group: "times", board: "course-1"};
export const COURSE_TWO: LeaderboardKey = {group: "times", board: "course-2"};
export const WAVES: LeaderboardKey = {group: "waves", board: "endless"};
export const TEAM_HARD: LeaderboardKey = {group: "teams", board: "hard"};
export const OFFER: OnlineOffer = {format: ONLINE_FORMAT, version: ONLINE_VERSION, leaderboards: true};
export const GEMS: ScoreDetails = {gems: 2};
export const WAVE: ScoreDetails = {wave: 3};
export const NO_DETAILS: ScoreDetails = {};
export const HTML_PAGE = "<!doctype html><title>Games</title>";
export const NOT_FOUND = 404;

const OK = 200;
const POST = "POST";
const TEST_REQUEST_TIMEOUT_MS = 1000;

export interface SiteRequest {
    readonly method: string;
    readonly url: string;
    readonly body: unknown;
    readonly init: RequestInit;
}

export type Reply = () => Response | Promise<Response>;

export function json(data: unknown, status: number = OK): Reply {
    return () => new Response(JSON.stringify(data), {status});
}

export function text(body: string, status: number = OK): Reply {
    return () => new Response(body, {status});
}

export function unreachable(): Promise<Response> {
    return Promise.reject(new TypeError("fetch failed"));
}

export function neverAnswered(): Promise<Response> {
    return new Promise(() => {});
}

export interface HeldReply {
    readonly reply: Reply;
    readonly release: (reply: Reply) => void;
}

export function heldReply(): HeldReply {
    let release: (reply: Reply) => void = () => {};
    const released = new Promise<Reply>(resolve => {
        release = resolve;
    });
    return {reply: () => released.then(reply => reply()), release};
}

export function scoreUrl({group, board}: LeaderboardKey, query: string = ""): string {
    return `${OFFER_URL}/scores/${group}/${board}${query}`;
}

export function row(place: number, name: string, score: number, details: ScoreDetails = GEMS): LeaderboardRow {
    return {place, name, score, details};
}

export function pageOf(count: number, rows: readonly LeaderboardRow[], own?: LeaderboardRow): LeaderboardPage {
    return {count, rows, own};
}

export class ScriptedSite implements PlatformSite {
    public readonly requests: SiteRequest[] = [];
    public offer: Reply = json(OFFER);
    public list: Reply = json(pageOf(0, []));
    public post: Reply = json(pageOf(0, []));

    public constructor(public readonly folderUrl: string = FOLDER_URL) {
    }

    public get lines(): string[] {
        return this.requests.map(({method, url}) => `${method} ${url}`);
    }

    public get posts(): unknown[] {
        return this.requests.filter(({method}) => method === POST).map(({body}) => body);
    }

    public readonly request = async (url: string, init: RequestInit = {}): Promise<Response> => {
        const method = init.method ?? "GET";
        this.requests.push({method, url, init, body: init.body === undefined ? undefined : JSON.parse(String(init.body))});
        if (method === POST) return this.post();
        return url.includes("/scores/") ? this.list() : this.offer();
    };
}

export function testLeaderboardSettings(): LeaderboardSettings {
    const times = Object.assign(new LeaderboardGroup(), {
        id: "times", best: LeaderboardBest.Lowest, min: 100, max: 60_000, details: [{id: "gems", max: 5}], boards: [COURSE_ONE.board, COURSE_TWO.board],
    });
    const waves = Object.assign(new LeaderboardGroup(), {id: "waves", max: 1000, boards: [WAVES.board]});
    const teams = Object.assign(new LeaderboardGroup(), {id: "teams", players: LeaderboardPlayers.Team, min: 1, max: 1000, details: [{id: "wave", max: 50}], boards: [TEAM_HARD.board]});
    return Object.assign(new LeaderboardSettings(), {groups: [times, waves, teams]});
}

export interface LeaderboardRig {
    readonly world: World;
    readonly leaderboards: Leaderboards;
    readonly saveData: SaveData;
}

export async function leaderboardRig(site: PlatformSite | undefined, store: MemorySaveDataStore = new MemorySaveDataStore(), requestTimeoutMs: number = TEST_REQUEST_TIMEOUT_MS): Promise<LeaderboardRig> {
    const world = new World({platform: new MemoryPlatform({site})});
    const saveData = world.resources.insert(await SaveData.open(store)), settings = world.resources.insert(testLeaderboardSettings());
    return {world, saveData, leaderboards: world.resources.insert(new Leaderboards({site, settings, saveData, player: world.resources.getOrCreate(OnlinePlayer), requestTimeoutMs}))};
}

export async function connectedRig(site: PlatformSite, playerName: string, store?: MemorySaveDataStore): Promise<LeaderboardRig> {
    const rig = await leaderboardRig(site, store);
    rig.leaderboards.connect();
    await rig.leaderboards.settled();
    rig.leaderboards.rename(playerName);
    await rig.leaderboards.settled();
    return rig;
}
