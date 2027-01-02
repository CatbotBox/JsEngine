import {createSystems} from "../core/createSystems";
import {NetworkRoles} from "../core/networkRoles";
import {World} from "../core/world";
import {NetworkClient} from "../network/networkClient";
import {DEFAULT_NETWORK_LINK_SETTINGS} from "../network/networkLink";
import {NetworkServer} from "../network/networkServer";
import {NETWORK_SYSTEMS} from "../network/networkSystems";
import type {NetworkClientTransport} from "../network/networkTransport";
import {describe, expect, test} from "../testing/harness";
import {MemoryNetwork, memoryNetworkUrl, PERFECT_MEMORY_NETWORK_CONDITIONS} from "../testing/memoryNetwork";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {nextTask} from "../testing/promises";
import {lastingWorldPath, lastingWorldPlayPath} from "./lastingWorldProtocol";
import type {LastingWorldOffer} from "./lastingWorldProtocol";
import {installWorldJoining, isPlayingAlone, JOIN_WAITS_MS, WorldJoinState} from "./worldJoining";
import type {WorldJoining} from "./worldJoining";

const TICK_MS = 50;
const SITE = "https://games.test/";
const GAME = "cave";
const OPEN: LastingWorldOffer = {version: "a", isOpen: true, isFull: false};
const LONGEST_WAIT_MS = JOIN_WAITS_MS.at(-1)!;
const SETTLE_MS = 500;
const ANY_FREE_PORT = 0;
const NOT_FOUND = 404;
const RESTART_SECONDS = 30;

class Visit {
    public offerOrStatus: LastingWorldOffer | number = OPEN;
    public readonly reloads: string[] = [];
    public readonly connectedUrls: string[] = [];
    public readonly client: NetworkClient;
    public readonly joining: WorldJoining;
    public readonly world: World;
    public asks = 0;
    private readonly network = new MemoryNetwork({seed: 1, conditions: PERFECT_MEMORY_NETWORK_CONDITIONS});
    private serverWorld: World | undefined;
    private port = ANY_FREE_PORT;

    public constructor(hasSite = true) {
        const request = async (url: string): Promise<Response> => {
            this.asks++;
            expect(url).toBe(SITE + lastingWorldPath(GAME));
            return typeof this.offerOrStatus === "number" ? new Response("{}", {status: this.offerOrStatus}) : Response.json(this.offerOrStatus);
        };
        const platform = new MemoryPlatform(hasSite ? {site: {folderUrl: `${SITE}${GAME}/`, request}} : {});
        this.world = new World({platform: Object.assign(platform, {reloadForUpdate: (version: string) => void this.reloads.push(version)})});
        createSystems(this.world, NETWORK_SYSTEMS, NetworkRoles.Client);
        const transport: NetworkClientTransport = {connect: (url, handlers) => {
            this.connectedUrls.push(url);
            return this.network.clientTransport.connect(memoryNetworkUrl(this.port), handlers);
        }};
        this.client = this.world.resources.insert(new NetworkClient(transport, this.network.now));
        this.joining = installWorldJoining(this.world);
    }

    public startServer(): NetworkServer {
        const world = this.serverWorld = new World({platform: new MemoryPlatform()});
        createSystems(world, NETWORK_SYSTEMS, NetworkRoles.Server);
        const server = world.resources.getOrCreate(NetworkServer);
        this.port = server.listen(this.network.serverTransport, ANY_FREE_PORT, DEFAULT_NETWORK_LINK_SETTINGS, this.network.now).port;
        return server;
    }

    public stopServer(): void {
        this.serverWorld?.resources.get(NetworkServer).close();
        this.serverWorld = undefined;
    }

    public async pass(ms: number): Promise<void> {
        for (let passedMs = 0; passedMs < ms; passedMs += TICK_MS) {
            this.network.advance(TICK_MS);
            this.serverWorld?.step(TICK_MS);
            this.world.step(TICK_MS);
            await nextTask();
        }
    }
}

describe("joining a lasting world", () => {
    test("finds the world of the page's own site, and comes back after the connection was lost", async () => {
        const visit = new Visit();
        visit.startServer();
        await visit.pass(SETTLE_MS);
        expect([visit.joining.state, visit.connectedUrls]).toEqual([WorldJoinState.Joined, [`wss://games.test/${lastingWorldPlayPath(GAME)}`]]);
        visit.stopServer();
        visit.offerOrStatus = {...OPEN, isOpen: false};
        await visit.pass(4 * LONGEST_WAIT_MS);
        expect([visit.joining.state, visit.connectedUrls.length, isPlayingAlone(visit.world)]).toEqual([WorldJoinState.Lost, 1, false]);
        expect(visit.asks).toBeLessThan(20);
        visit.startServer();
        visit.offerOrStatus = OPEN;
        await visit.pass(LONGEST_WAIT_MS + SETTLE_MS);
        expect([visit.joining.state, visit.reloads]).toEqual([WorldJoinState.Joined, []]);
    });

    test("plays alone without a site or on one that has no world for the game", async () => {
        const alone = new Visit(false), plain = new Visit();
        plain.offerOrStatus = NOT_FOUND;
        for (const visit of [alone, plain]) {
            await visit.pass(LONGEST_WAIT_MS);
            expect([visit.joining.state, isPlayingAlone(visit.world), visit.connectedUrls]).toEqual([WorldJoinState.PlayingAlone, true, []]);
        }
        expect(plain.asks).toBe(1);
    });

    test("waits while the world is full", async () => {
        const visit = new Visit();
        visit.startServer();
        visit.offerOrStatus = {...OPEN, isFull: true};
        await visit.pass(SETTLE_MS);
        expect([visit.joining.state, visit.connectedUrls]).toEqual([WorldJoinState.Full, []]);
        visit.offerOrStatus = OPEN;
        await visit.pass(LONGEST_WAIT_MS);
        expect(visit.joining.state).toBe(WorldJoinState.Joined);
    });

    test("hears of a restart, and asks for a new page when the version has changed", async () => {
        const visit = new Visit(), server = visit.startServer();
        await visit.pass(SETTLE_MS);
        expect(visit.client.restartInMsOrNone).toBeUndefined();
        server.announceRestart(RESTART_SECONDS);
        await visit.pass(SETTLE_MS);
        expect(visit.client.restartInMsOrNone! > (RESTART_SECONDS - 1) * 1000 && visit.client.restartInMsOrNone! < RESTART_SECONDS * 1000).toBe(true);
        visit.stopServer();
        await visit.pass(TICK_MS);
        visit.startServer();
        visit.offerOrStatus = {...OPEN, version: "b"};
        await visit.pass(LONGEST_WAIT_MS);
        expect([visit.joining.state, new Set(visit.reloads), visit.client.restartInMsOrNone]).toEqual([WorldJoinState.Outdated, new Set(["b"]), undefined]);
    });

    test("doesn't come back when the game itself disconnected", async () => {
        const visit = new Visit();
        visit.startServer();
        await visit.pass(SETTLE_MS);
        visit.client.disconnect();
        await visit.pass(2 * LONGEST_WAIT_MS);
        expect([visit.joining.state, visit.connectedUrls.length]).toEqual([WorldJoinState.Refused, 1]);
    });
});
