import {commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {TanksConfig, TanksState} from "../generated/config";
import {BOT_TEAM, Crate, NO_PLAYER, NO_RESET, Pickup, Shell, Tank, TankRound} from "./components";
import {isVersus, ticksOf} from "./session";
import {runsArena} from "./flow/runPhases";
import {spawnCrates, spawnRound} from "./arenaSpawns";
import {botTeamKillsToWinOf, currentArenaOf, playerKillsToWinOf} from "./campaign";
import {ShellHitSystem} from "./shellHitSystem";

const NO_ROUNDS = 0;
const NO_KILLS = 0;
const TEAM_WINNER = 1;
const ROUND_ROWS = {write: {round: TankRound}};
const SCORE_ROWS = {read: {tank: Tank}};
const RESET_ROWS = {write: {tank: Tank}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class RoundSystem extends System {
    private _rounds = this.createEntityQuery([TankRound]);
    private _tanks = this.createEntityQuery([Tank]);
    private _shells = this.createEntityQuery([Shell]);
    private _crates = this.createEntityQuery([Crate]);
    private _pickups = this.createEntityQuery([Pickup]);
    private _config!: TanksConfig;
    private _buffer!: EntityCommandBuffer;
    private _tick = 0;
    private _winner = NO_PLAYER;
    private _botTeamKills = NO_KILLS;
    private _playerKillsToWin = 0;
    private _botTeamKillsToWin = 0;
    private _respawnTick = 0;
    private _versus = false;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShellHitSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
    }

    onUpdate(): void {
        if (!runsArena(this.world)) return;
        this._config = this.world.resources.get(TanksConfig);
        this._buffer = commandBufferOf(this.world);
        this._tick = this.world.time.tickCount;
        if (this._rounds.entityCountIncludingDisabled() === NO_ROUNDS) {
            spawnRound(this.world, this._buffer);
            spawnCrates(this.world, this._buffer, currentArenaOf(this.world).cratePoints);
            return;
        }
        this._versus = isVersus(this.world);
        this._playerKillsToWin = playerKillsToWinOf(this.world);
        this._botTeamKillsToWin = botTeamKillsToWinOf(this.world);
        this._rounds.stream(ROUND_ROWS).consume(({round}) => this.updateRound(round));
    }

    private updateRound(round: TankRound): typeof Unchanged | undefined {
        if (round.winnerPlayer === NO_PLAYER) {
            const winner = this.winnerOf();
            if (winner === NO_PLAYER) return Unchanged;
            round.winnerPlayer = winner;
            if (this._versus) round.resetTick = this._tick + ticksOf(this.world, this._config.freeForAll.winBannerMs);
            return undefined;
        }
        if (round.resetTick === NO_RESET || this._tick < round.resetTick) return Unchanged;
        round.winnerPlayer = NO_PLAYER;
        round.resetTick = NO_RESET;
        this.resetArena();
        return undefined;
    }

    private winnerOf(): number {
        this._winner = NO_PLAYER;
        this._botTeamKills = NO_KILLS;
        this._tanks.stream(SCORE_ROWS).consume(({tank}) => {
            if (tank.playerNumber === NO_PLAYER) this._botTeamKills = Math.max(this._botTeamKills, tank.kills);
            else if (this._versus && this._winner === NO_PLAYER && tank.kills >= this._playerKillsToWin) this._winner = tank.playerNumber;
        });
        if (!this._versus && this.world.resources.get(TanksState).stageKills >= this._playerKillsToWin) this._winner = TEAM_WINNER;
        return this._winner === NO_PLAYER && this._botTeamKills >= this._botTeamKillsToWin ? BOT_TEAM : this._winner;
    }

    private resetArena(): void {
        this._respawnTick = this._tick + ticksOf(this.world, this._config.freeForAll.resetRespawnMs);
        this._tanks.stream(RESET_ROWS).consume(({tank}) => {
            tank.kills = NO_KILLS;
            tank.respawnTick = this._respawnTick;
        });
        this._shells.stream({}, WITH_ENTITIES).consume(({entity}) => this._buffer.destroyEntity(entity));
        this._crates.stream({}, WITH_ENTITIES).consume(({entity}) => this._buffer.destroyEntity(entity));
        this._buffer.destroyQuery(this._pickups);
        spawnCrates(this.world, this._buffer, currentArenaOf(this.world).cratePoints);
    }
}
