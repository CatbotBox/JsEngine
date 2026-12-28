import {App, createSystems, NetworkRoles} from "../../core";
import type {World} from "../../core";
import {heldReply, json, NOT_FOUND, text} from "../../leaderboards/leaderboardTestRig";
import type {Reply, SiteRequest} from "../../leaderboards/leaderboardTestRig";
import {NetworkClient} from "../../network/networkClient";
import {DEFAULT_NETWORK_LINK_SETTINGS} from "../../network/networkLink";
import {NetworkServer} from "../../network/networkServer";
import {NETWORK_SYSTEMS} from "../../network/networkSystems";
import type {PlatformSite} from "../../platform/platform";
import {MemoryNetwork, memoryNetworkUrl} from "../../testing/memoryNetwork";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {nextTask} from "../../testing/promises";
import {coopSessionOf} from "../coopSession";
import type {CoopSession} from "../coopSession";
import {COOP_SYSTEMS} from "../coopSystems";
import type {MatchRefusal, MatchSeat} from "./matchProtocol";
import {QUICK_PLAY_SYSTEMS} from "./quickPlayOfferSystem";

export const FOLDER_URL = "https://games.example/play/swarm/";
export const MATCHES_URL = "https://games.example/play/__online/swarm/matches";
export const VERSION = "a1b2c3";
export const COOP_MODE = "coop";
export const SEAT: MatchSeat = {code: "K7QX2M", seat: "0123456789abcdef0123456789abcdef", mode: COOP_MODE};
export const OTHER_SEAT: MatchSeat = {...SEAT, code: "ABCDEF"};
export const OFFERED: Reply = json({version: VERSION});
export const NOT_OFFERED: Reply = text("", NOT_FOUND);
export const MATCH_PORT = 7001;

const REFUSED_STATUS = 409;
const NETWORK_SEED = 7;
const STEP_MS = 10;
const SETTLE_STEPS = 10;
const GET = "GET";

export function refusal(reason: MatchRefusal | string): Reply {
    return json({error: "No.", reason}, REFUSED_STATUS);
}

export function playUrlOf({code, seat}: MatchSeat): string {
    return `wss://games.example/play/__online/swarm/matches/${code}/play?seat=${seat}`;
}

export class MatchSite implements PlatformSite {
    public readonly requests: SiteRequest[] = [];
    public offer: Reply = OFFERED;
    public answer: Reply = json(SEAT);

    public constructor(public readonly openedMatchOrNone?: string, public readonly folderUrl: string = FOLDER_URL) {
    }

    public get posts(): (readonly [url: string, body: unknown])[] {
        return this.requests.filter(({method}) => method !== GET).map(({url, body}) => [url, body]);
    }

    public hold(): (reply: Reply) => void {
        const {reply, release} = heldReply();
        this.answer = reply;
        return release;
    }

    public readonly request = async (url: string, init: RequestInit = {}): Promise<Response> => {
        const method = init.method ?? GET;
        this.requests.push({method, url, init, body: init.body === undefined ? undefined : JSON.parse(String(init.body))});
        return method === GET ? this.offer() : this.answer();
    };
}

export class MatchPlayer {
    public readonly network = new MemoryNetwork({seed: NETWORK_SEED});
    public readonly world: World;
    public readonly client: NetworkClient;
    public readonly openedSockets: string[] = [];
    private readonly worlds: World[] = [];

    public constructor(public readonly site?: MatchSite) {
        this.world = new App({platform: new MemoryPlatform({site})}).createWorld();
        createSystems(this.world, [...NETWORK_SYSTEMS, ...COOP_SYSTEMS, ...QUICK_PLAY_SYSTEMS], NetworkRoles.Client);
        this.client = this.world.resources.insert(new NetworkClient({
            connect: (url, handlers) => {
                this.openedSockets.push(url);
                return this.network.clientTransport.connect(memoryNetworkUrl(MATCH_PORT), handlers);
            },
        }, this.network.now));
        this.worlds.push(this.world);
    }

    public get session(): CoopSession {
        return coopSessionOf(this.world);
    }

    public startMatch(): NetworkServer {
        const world = new App({platform: new MemoryPlatform()}).createWorld();
        createSystems(world, NETWORK_SYSTEMS, NetworkRoles.Server);
        const server = world.resources.getOrCreate(NetworkServer);
        server.listen(this.network.serverTransport, MATCH_PORT, DEFAULT_NETWORK_LINK_SETTINGS, this.network.now);
        this.worlds.push(world);
        return server;
    }

    public step(): void {
        this.network.advance(STEP_MS);
        for (const world of this.worlds) world.step(STEP_MS);
    }

    public async settle(): Promise<this> {
        for (let step = 0; step < SETTLE_STEPS; step++) {
            this.step();
            await nextTask();
        }
        return this;
    }
}
