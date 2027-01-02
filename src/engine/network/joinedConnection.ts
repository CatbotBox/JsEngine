import type {Entity} from "../core/entity";
import {ConnectionInputCommands} from "./connectionInputCommands";
import {GameMessageAllowances} from "./gameMessageKinds";
import type {NetworkLink} from "./networkLink";

export const NO_PLAYER_ID = "";

const NOT_AWAY = undefined;

export interface JoinedPlayer {
    readonly id: string;
    readonly tag: Uint8Array;
}

export class JoinedConnection {
    public readonly messageAllowances: GameMessageAllowances;
    public mustReleaseInputs = false;
    public leftOnPurpose = false;
    private _inputs = new ConnectionInputCommands();
    private _rejoins = 0;
    private awaySinceMs: number | undefined = NOT_AWAY;

    public constructor(public readonly id: number, public readonly entity: Entity, private _link: NetworkLink, private _addressOrNone: string | undefined, private _playerOrNone: JoinedPlayer | undefined, private readonly nowMs: () => number) {
        this.messageAllowances = new GameMessageAllowances(nowMs);
    }

    public get link(): NetworkLink {
        return this._link;
    }

    public get inputs(): ConnectionInputCommands {
        return this._inputs;
    }

    public get addressOrNone(): string | undefined {
        return this._addressOrNone;
    }

    public get playerOrNone(): JoinedPlayer | undefined {
        return this._playerOrNone;
    }

    public get playerId(): string {
        return this._playerOrNone?.id ?? NO_PLAYER_ID;
    }

    public get isAway(): boolean {
        return this.awaySinceMs !== NOT_AWAY;
    }

    public get awayMs(): number {
        return this.awaySinceMs === NOT_AWAY ? 0 : this.nowMs() - this.awaySinceMs;
    }

    public get rejoins(): number {
        return this._rejoins;
    }

    public goAway(): void {
        this.awaySinceMs = this.nowMs();
        this._inputs = new ConnectionInputCommands();
        this.mustReleaseInputs = true;
    }

    public comeBack(link: NetworkLink, addressOrNone: string | undefined, player: JoinedPlayer): void {
        this.awaySinceMs = NOT_AWAY;
        this.leftOnPurpose = false;
        this.mustReleaseInputs = true;
        this._link = link;
        this._addressOrNone = addressOrNone;
        this._playerOrNone = player;
        this._inputs = new ConnectionInputCommands();
        this._rejoins++;
    }
}
