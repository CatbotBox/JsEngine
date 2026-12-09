import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, NetworkServer, NO_GHOST_OWNER, PredictedSimulationGroup} from "@jsengine/engine/network";
import type {NetworkServerConnection} from "@jsengine/engine/network";
import {TanksConfig} from "../generated/config";
import {BOT_OWNER, NO_PLAYER, Tank} from "./components";
import {isServerHost, runsArena, ticksOf} from "./session";
import {spawnTank} from "./arenaSpawns";
import {TankBot} from "./bots/tankBot";

const NO_SPAWN_POINTS_REASON = "TanksConfig.spawnPoints is empty: list one spawn point per player";
const FIRST_PLAYER = 1;
const OWNED_ROWS = {read: {tank: Tank, owner: GhostOwner}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class PlayerTankSystem extends System {
    private _tanks = this.createEntityQuery([Tank, GhostOwner]);
    private readonly _owners: number[] = [];
    private readonly _players: number[] = [];
    private _connections: readonly NetworkServerConnection[] = [];
    private _buffer!: EntityCommandBuffer;
    private _config!: TanksConfig;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
    }

    onUpdate(): void {
        if (!runsArena(this.world)) return;
        this._config = this.world.resources.get(TanksConfig);
        this._buffer = commandBufferOf(this.world);
        this._connections = isServerHost(this.world) ? this.world.resources.get(NetworkServer).connections : [];
        this._owners.length = 0;
        this._players.length = 0;
        this._tanks.stream(OWNED_ROWS, WITH_ENTITIES).consume(({entity, tank, owner}) => {
            if (tank.playerNumber === NO_PLAYER) return;
            if (isServerHost(this.world) && !this._connections.some(connection => connection.id === owner.connectionId)) this._buffer.destroyEntity(entity);
            else this.claim(owner.connectionId, tank.playerNumber);
        });
        if (isServerHost(this.world)) this.spawnJoinedPlayers();
        else if (!this._owners.includes(NO_GHOST_OWNER)) this.spawnOfflinePlayer();
    }

    private claim(ownerId: number, playerNumber: number): void {
        this._owners.push(ownerId);
        this._players.push(playerNumber);
    }

    private spawnJoinedPlayers(): void {
        for (const connection of this._connections) {
            if (this._owners.includes(connection.id) || this._owners.length >= this._config.maxPlayers) continue;
            this.spawnPlayer(connection.id, this.freePlayerNumber());
        }
    }

    private spawnOfflinePlayer(): void {
        this.spawnPlayer(NO_GHOST_OWNER, FIRST_PLAYER);
        const wakeTick = this.world.time.tickCount + ticksOf(this.world, this._config.bot.wakeMs);
        for (const point of this._config.botPoints) this._buffer.addComponent(spawnTank(this.world, this._buffer, BOT_OWNER, NO_PLAYER, point).root, this.sleepingBot(wakeTick));
    }

    private sleepingBot(wakeTick: number): TankBot {
        const bot = new TankBot();
        bot.nextLookTick = wakeTick;
        return bot;
    }

    private freePlayerNumber(): number {
        let player = FIRST_PLAYER;
        while (this._players.includes(player)) player++;
        return player;
    }

    private spawnPlayer(ownerId: number, playerNumber: number): void {
        const points = this._config.spawnPoints;
        if (points.length === 0) throw new Error(NO_SPAWN_POINTS_REASON);
        spawnTank(this.world, this._buffer, ownerId, playerNumber, points[(playerNumber - FIRST_PLAYER) % points.length]);
        this.claim(ownerId, playerNumber);
    }
}
