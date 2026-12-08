import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {LocalPosition} from "@jsengine/engine/translation";
import {TanksConfig} from "../generated/config";
import {ALIVE, Crate, NO_PLAYER, Shell, Tank, TankRound} from "./components";
import {runsArena, ticksOf} from "./session";
import {spawnCrates, spawnRound} from "./arenaSpawns";
import {ShellHitSystem} from "./shellHitSystem";

const NO_ROUNDS = 0;
const RESET_DUE = 0;
const NO_KILLS = 0;
const READY = 0;
const ROUND_ROWS = {write: {round: TankRound}};
const SCORE_ROWS = {read: {tank: Tank}};
const RESET_ROWS = {write: {tank: Tank, position: LocalPosition}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class RoundSystem extends System {
    private _rounds = this.createEntityQuery([TankRound]);
    private _tanks = this.createEntityQuery([Tank, LocalPosition]);
    private _shells = this.createEntityQuery([Shell]);
    private _crates = this.createEntityQuery([Crate]);
    private _config!: TanksConfig;
    private _buffer!: EntityCommandBuffer;
    private _winner = NO_PLAYER;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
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
        if (this._rounds.entityCountIncludingDisabled() === NO_ROUNDS) {
            spawnRound(this.world, this._buffer);
            spawnCrates(this.world, this._buffer);
            return;
        }
        this._rounds.stream(ROUND_ROWS).consume(({round}) => this.updateRound(round));
    }

    private updateRound(round: TankRound): typeof Unchanged | undefined {
        if (round.winnerPlayer === NO_PLAYER) {
            this._winner = NO_PLAYER;
            this._tanks.stream(SCORE_ROWS).consume(({tank}) => {
                if (this._winner === NO_PLAYER && tank.playerNumber !== NO_PLAYER && tank.kills >= this._config.killsToWin) this._winner = tank.playerNumber;
            });
            if (this._winner === NO_PLAYER) return Unchanged;
            round.winnerPlayer = this._winner;
            round.resetRemainingTicks = ticksOf(this.world, this._config.winBannerMs);
            return undefined;
        }
        round.resetRemainingTicks--;
        if (round.resetRemainingTicks > RESET_DUE) return undefined;
        round.winnerPlayer = NO_PLAYER;
        this.resetArena();
        return undefined;
    }

    private resetArena(): void {
        this._tanks.stream(RESET_ROWS).consume(({tank, position}) => {
            tank.kills = NO_KILLS;
            tank.respawnRemainingTicks = ALIVE;
            tank.fireCooldownTicks = READY;
            tank.heading = tank.spawnHeading;
            position.x = tank.xUnits = tank.spawnXUnits;
            position.y = tank.yUnits = tank.spawnYUnits;
        });
        this._shells.stream({}, WITH_ENTITIES).consume(({entity}) => this._buffer.destroyEntity(entity));
        this._crates.stream({}, WITH_ENTITIES).consume(({entity}) => this._buffer.destroyEntity(entity));
        spawnCrates(this.world, this._buffer);
    }
}
