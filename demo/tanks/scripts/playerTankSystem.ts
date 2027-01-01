import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, NetworkServer, NO_GHOST_OWNER, PredictedSimulationGroup} from "@jsengine/engine/network";
import type {NetworkServerConnection} from "@jsengine/engine/network";
import {TanksConfig, TanksState} from "../generated/resources";
import type {TankSpawnPoint} from "../generated/resources";
import {BOT_OWNER, BOT_TEAM, NO_PLAYER, PLAYERS_TEAM, STANDARD_KIND, Tank} from "./components";
import {isCoop, isServerHost, isVersus, playsCampaign, playsSurvival} from "./session";
import {runsArena} from "./flow/runPhases";
import {spawnTank} from "./arenaSpawns";
import {currentArenaOf, noiseGroupOf, stageLineupOf} from "./campaign";
import {botWakeTickOf, spawnBotTank} from "./bots/botSpawns";
import {noiseKeyOf} from "./seededNoise";

const FIRST_PLAYER = 1;
const NO_BOTS = 0;
const NO_TIME = 0;
const OWNED_ROWS = {read: {tank: Tank, owner: GhostOwner}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class PlayerTankSystem extends System {
    private _tanks = this.createEntityQuery([Tank, GhostOwner]);
    private readonly _owners: number[] = [];
    private readonly _players: number[] = [];
    private _connections: readonly NetworkServerConnection[] = [];
    private _buffer!: EntityCommandBuffer;
    private _config!: TanksConfig;
    private _hosting = false;
    private _botCount = NO_BOTS;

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
        if (!runsArena(this.world) || isVersus(this.world)) return;
        this._hosting = isServerHost(this.world);
        this._config = this.world.resources.get(TanksConfig);
        this._buffer = commandBufferOf(this.world);
        this._connections = this._hosting ? this.world.resources.get(NetworkServer).connections : [];
        this._owners.length = 0;
        this._players.length = 0;
        this._botCount = NO_BOTS;
        this._tanks.stream(OWNED_ROWS, WITH_ENTITIES).consume(({entity, tank, owner}) => {
            if (tank.playerNumber === NO_PLAYER) this._botCount++;
            else if (this._hosting && !this._connections.some(connection => connection.id === owner.connectionId)) this._buffer.destroyEntity(entity);
            else this.claim(owner.connectionId, tank.playerNumber);
        });
        if (this._hosting) this.spawnJoinedPlayers();
        else if (!this._owners.includes(NO_GHOST_OWNER)) this.spawnPlayer(NO_GHOST_OWNER, FIRST_PLAYER, PLAYERS_TEAM);
        if (playsCampaign(this.world) && !playsSurvival(this.world) && this._botCount === NO_BOTS) this.spawnLineup();
    }

    private claim(ownerId: number, playerNumber: number): void {
        this._owners.push(ownerId);
        this._players.push(playerNumber);
    }

    private spawnJoinedPlayers(): void {
        for (const connection of this._connections) {
            if (this._owners.includes(connection.id) || this._owners.length >= this._config.maxPlayers) continue;
            this.spawnPlayer(connection.id, this.freePlayerNumber(), PLAYERS_TEAM);
        }
    }

    private spawnLineup(): void {
        const wakeTick = botWakeTickOf(this.world), group = noiseGroupOf(this.world);
        stageLineupOf(this.world).forEach((point, ordinal) => spawnBotTank(this.world, this._buffer, point, BOT_OWNER, BOT_TEAM, wakeTick, noiseKeyOf(group, ordinal)));
    }

    private freePlayerNumber(): number {
        let player = FIRST_PLAYER;
        while (this._players.includes(player)) player++;
        return player;
    }

    private spawnPlayer(ownerId: number, playerNumber: number, team: number): void {
        const points = this.spawnPoints();
        spawnTank(this.world, this._buffer, {ownerId, playerNumber, team, kind: STANDARD_KIND}, points[(playerNumber - FIRST_PLAYER) % points.length], this.protectionMs());
        this.claim(ownerId, playerNumber);
    }

    private spawnPoints(): readonly TankSpawnPoint[] {
        const arena = currentArenaOf(this.world), coop = isCoop(this.world), points = coop ? arena.coopSpawnPoints : arena.spawnPoints;
        if (points.length === 0) throw new Error(`the arena ${arena.name} in TanksConfig.arenas has no ${coop ? "coopSpawnPoints" : "spawnPoints"}: list one per player`);
        return points;
    }

    private protectionMs(): number {
        const joiningMidStage = isCoop(this.world) && this.world.resources.get(TanksState).phaseTimeMs > NO_TIME;
        return joiningMidStage ? this._config.coop.joinProtectionMs : this._config.tank.spawnProtectionMs;
    }
}
