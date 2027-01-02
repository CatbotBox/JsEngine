import {createSystems, NetworkRoles} from "../core";
import type {World} from "../core";
import {NetworkClient} from "../network/networkClient";
import {NetworkCloseReason} from "../network/networkCloseReason";
import {NetworkSettings} from "../network/networkSettings";
import {NETWORK_SYSTEMS} from "../network/networkSystems";
import type {NetworkClientTransport, NetworkTransportConnection, NetworkTransportHandlers} from "../network/networkTransport";
import {MemoryPlayerKeyStore} from "../players/playerKeyStore";
import {PlayerKeyring} from "../players/playerKeyring";
import {PlayerSettings} from "../players/playerSettings";
import {PLAYER_SYSTEMS} from "../players/playerSystems";
import {PlayerKeyPlace, ServerPlayers} from "../players/serverPlayers";
import {MemorySaveDataStore} from "../saveData/memorySaveDataStore";
import {SaveData} from "../saveData/saveData";
import {pilotInputMap} from "./inputCommandRig";
import {LocalToWorldSystem} from "../translation/localToWorldSystem";
import {PredictionRig, ShipMoveSystem} from "./predictionRig";
import {nextTask} from "./promises";
import {replicationRegistry} from "./replicationComponents";
import {SceneManager} from "../scene/sceneManager";

const CUT_DETAIL = "cut by the test";
const TICKS_BETWEEN_TASKS = 5;

export class RecordingTransport implements NetworkClientTransport {
    public readonly sent: Uint8Array[] = [];
    public readonly urls: string[] = [];
    private latest: {readonly connection: NetworkTransportConnection, readonly handlers: NetworkTransportHandlers} | undefined;

    public constructor(private readonly transport: NetworkClientTransport, private readonly urlOrNone?: string) {
    }

    public connect(url: string, handlers: NetworkTransportHandlers): NetworkTransportConnection {
        this.urls.push(url);
        const connection = this.transport.connect(this.urlOrNone ?? url, handlers);
        this.latest = {connection, handlers};
        return {
            send: message => {
                this.sent.push(message.slice());
                connection.send(message);
            },
            close: () => connection.close(),
        };
    }

    public cut(): void {
        this.latest!.connection.close();
        this.latest!.handlers.closed(NetworkCloseReason.TransportError, CUT_DETAIL);
    }
}

export interface PlayerOptions {
    readonly browser?: MemorySaveDataStore;
    readonly address?: string;
    readonly realUrl?: string;
    readonly connectTo?: string;
}

export interface RigPlayer {
    readonly world: World;
    readonly client: NetworkClient;
    readonly keyring: PlayerKeyring;
    readonly transport: RecordingTransport;
    readonly browser: MemorySaveDataStore;
}

export class PlayerRig {
    public readonly prediction = new PredictionRig();
    public readonly settings = new PlayerSettings();
    public readonly keys = new MemoryPlayerKeyStore();
    private readonly worlds: World[] = [];

    public constructor(configure: (settings: PlayerSettings, network: NetworkSettings) => void = () => undefined) {
        const {world} = this.server;
        configure(this.settings, world.resources.getOrCreate(NetworkSettings));
        world.resources.insert(this.settings);
        world.resources.insert(new PlayerKeyPlace(this.keys));
        world.resources.insert(new ServerPlayers(this.settings, () => this.keys, this.network.now));
        createSystems(world, PLAYER_SYSTEMS, NetworkRoles.Server);
    }

    public get server() {
        return this.prediction.rig.server;
    }

    public get network() {
        return this.prediction.rig.sessions.network;
    }

    public async player({browser = new MemorySaveDataStore(), address, realUrl, connectTo = this.server.url}: PlayerOptions = {}): Promise<RigPlayer> {
        const world = this.prediction.rig.sessions.app.createWorld(), {network} = this;
        const transport = new RecordingTransport(address === undefined ? network.clientTransport : network.clientTransportFrom(address), realUrl);
        const keyring = new PlayerKeyring(await SaveData.open(browser), this.settings.mostRejoinTries, network.now), client = new NetworkClient(transport, network.now);
        for (const resource of [this.settings, keyring, client, pilotInputMap()]) world.resources.insert(resource);
        createSystems(world, [...NETWORK_SYSTEMS, ...PLAYER_SYSTEMS, ShipMoveSystem, LocalToWorldSystem], NetworkRoles.Client);
        new SceneManager(world, replicationRegistry());
        this.worlds.push(world);
        client.connect(connectTo);
        return {world, client, keyring, transport, browser};
    }

    public async run(ticks: number): Promise<void> {
        for (let tick = 0; tick < ticks; tick++) {
            this.prediction.tick();
            for (const world of this.worlds) world.step();
            if (tick % TICKS_BETWEEN_TASKS === 0) await nextTask();
        }
    }
}
