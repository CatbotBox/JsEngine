import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, NetworkServer, NO_GHOST_OWNER, PredictedSimulationGroup} from "@jsengine/engine/network";
import type {NetworkServerConnection} from "@jsengine/engine/network";
import {TanksConfig} from "../generated/config";
import type {ArenaConfig} from "../generated/config";
import {BOT_OWNER, BOT_TEAM, NO_PLAYER, PLAYERS_TEAM, Tank} from "./components";
import {isServerHost} from "./session";
import {runsArena} from "./flow/runPhases";
import {spawnTank} from "./arenaSpawns";
import {currentArenaOf, currentStageOf} from "./campaign";
import {botWakeTickOf, spawnBotTank} from "./bots/botSpawns";

const FIRST_PLAYER = 1;
const OWNED_ROWS = {read: {tank: Tank, owner: GhostOwner}};
const WITH_ENTITIES = {includeEntity: true} as const;

function noSpawnPointsReason(arena: ArenaConfig): string {
    return `the arena ${arena.name} in TanksConfig.arenas has no spawn points: list one per player`;
}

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
            const playerNumber = this.freePlayerNumber();
            this.spawnPlayer(connection.id, playerNumber, playerNumber);
        }
    }

    private spawnOfflinePlayer(): void {
        this.spawnPlayer(NO_GHOST_OWNER, FIRST_PLAYER, PLAYERS_TEAM);
        const wakeTick = botWakeTickOf(this.world);
        for (const point of currentStageOf(this.world).bots) spawnBotTank(this.world, this._buffer, point, BOT_OWNER, BOT_TEAM, wakeTick);
    }

    private freePlayerNumber(): number {
        let player = FIRST_PLAYER;
        while (this._players.includes(player)) player++;
        return player;
    }

    private spawnPlayer(ownerId: number, playerNumber: number, team: number): void {
        const arena = currentArenaOf(this.world), points = arena.spawnPoints;
        if (points.length === 0) throw new Error(noSpawnPointsReason(arena));
        spawnTank(this.world, this._buffer, {ownerId, playerNumber, team}, points[(playerNumber - FIRST_PLAYER) % points.length], this._config.tank.spawnProtectionMs);
        this.claim(ownerId, playerNumber);
    }
}
