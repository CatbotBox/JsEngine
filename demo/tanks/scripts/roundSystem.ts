import {commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {TanksConfig, TanksState} from "../generated/resources";
import {BOT_TEAM, NO_PLAYER, Tank, TankRound} from "./components";
import {isVersus} from "./session";
import {runsArena} from "./flow/runPhases";
import {spawnCrates, spawnRound} from "./arenaSpawns";
import {botTeamKillsToWinOf, currentArenaOf, noiseGroupOf, playerKillsToWinOf} from "./campaign";
import {ShellHitSystem} from "./shellHitSystem";

const NO_ROUNDS = 0;
const NO_KILLS = 0;
const TEAM_WINNER = 1;
const ROUND_ROWS = {write: {round: TankRound}};
const SCORE_ROWS = {read: {tank: Tank}};

export class RoundSystem extends System {
    private _rounds = this.createEntityQuery([TankRound]);
    private _tanks = this.createEntityQuery([Tank]);
    private _winner = NO_PLAYER;
    private _botTeamKills = NO_KILLS;
    private _playerKillsToWin = 0;
    private _botTeamKillsToWin = 0;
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
        if (this._rounds.entityCountIncludingDisabled() === NO_ROUNDS) {
            const buffer = commandBufferOf(this.world);
            spawnRound(this.world, buffer);
            spawnCrates(this.world, buffer, currentArenaOf(this.world).cratePoints, noiseGroupOf(this.world));
            return;
        }
        this._versus = isVersus(this.world);
        this._playerKillsToWin = playerKillsToWinOf(this.world);
        this._botTeamKillsToWin = botTeamKillsToWinOf(this.world);
        this._rounds.stream(ROUND_ROWS).consume(({round}) => this.updateRound(round));
    }

    private updateRound(round: TankRound): typeof Unchanged | undefined {
        if (round.winnerPlayer !== NO_PLAYER) return Unchanged;
        const winner = this.winnerOf();
        if (winner === NO_PLAYER) return Unchanged;
        round.winnerPlayer = winner;
        return undefined;
    }

    private winnerOf(): number {
        this._winner = NO_PLAYER;
        this._botTeamKills = NO_KILLS;
        this._tanks.stream(SCORE_ROWS).consume(({tank}) => {
            if (this._versus) {
                if (this._winner === NO_PLAYER && tank.kills >= this._playerKillsToWin) this._winner = tank.team;
            } else if (tank.playerNumber === NO_PLAYER) {
                this._botTeamKills = Math.max(this._botTeamKills, tank.kills);
            }
        });
        if (!this._versus && this.world.resources.get(TanksState).stageKills >= this._playerKillsToWin) this._winner = TEAM_WINNER;
        return this._winner === NO_PLAYER && this._botTeamKills >= this._botTeamKillsToWin ? BOT_TEAM : this._winner;
    }
}
