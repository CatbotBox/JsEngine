import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, localGhostOwnerOf, PredictedSimulationGroup} from "@jsengine/engine/network";
import {TanksConfig} from "../../generated/resources";
import {BOT_TEAM, NO_PLAYER, Tank, TankRound} from "../components";
import {isVersus} from "../session";
import {TankSoundPlayer} from "./tankSoundPlayer";

const NOT_OBSERVED = Number.NaN;
const ROUND_ROWS = {read: {round: TankRound}};
const OWN_ROWS = {read: {tank: Tank, owner: GhostOwner}};

export class RoundSoundSystem extends System {
    private _rounds = this.createEntityQuery([TankRound]);
    private _tanks = this.createEntityQuery([Tank, GhostOwner]);
    private _sounds!: TankSoundPlayer;
    private _shownWinner = NOT_OBSERVED;
    private _winner = NO_PLAYER;
    private _ownPlayer = NO_PLAYER;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._rounds);
        this._sounds = this.world.resources.getOrCreate(TankSoundPlayer);
    }

    onUpdate(): void {
        this._winner = NO_PLAYER;
        this._rounds.stream(ROUND_ROWS).consume(({round}) => {
            this._winner = round.winnerPlayer;
        });
        const winner = this._winner, firstSighting = Number.isNaN(this._shownWinner), changed = winner !== this._shownWinner;
        this._shownWinner = winner;
        if (firstSighting || !changed || winner === NO_PLAYER) return;
        const sounds = this.world.resources.get(TanksConfig).sounds;
        this._sounds.playEverywhere(this.world, this.wonBySide(winner) ? sounds.roundWon : sounds.roundLost);
    }

    private wonBySide(winner: number): boolean {
        if (!isVersus(this.world)) return winner !== BOT_TEAM;
        const ownPlayer = this.ownPlayer();
        return ownPlayer === NO_PLAYER || ownPlayer === winner;
    }

    private ownPlayer(): number {
        const localOwner = localGhostOwnerOf(this.world);
        this._ownPlayer = NO_PLAYER;
        this._tanks.stream(OWN_ROWS).consume(({tank, owner}) => {
            if (owner.connectionId === localOwner && tank.playerNumber !== NO_PLAYER) this._ownPlayer = tank.playerNumber;
        });
        return this._ownPlayer;
    }
}
