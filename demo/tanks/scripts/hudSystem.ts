import {BeforeTranslationSystemGroup, INCLUDING_DISABLED, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, localGhostOwnerOf, NO_GHOST_OWNER} from "@jsengine/engine/network";
import {formatHudText, UiText} from "@jsengine/engine/ui";
import {TanksConfig} from "../generated/config";
import type {TanksHudConfig} from "../generated/config";
import {NO_PLAYER, Tank, TankRound, TanksHud} from "./components";
import {LookSystem} from "./lookSystem";
import {isConnectedClient, isConnectingClient} from "./session";

const NO_TEXT = "";
const NO_SCORE = -1;
const FIRST_PLAYER = 1;
const SCORE_ROWS = {read: {tank: Tank, owner: GhostOwner}};
const ROUND_ROWS = {read: {round: TankRound}};

export class HudSystem extends System {
    private _huds = this.createEntityQuery([TanksHud]);
    private _tanks = this.createEntityQuery([Tank, GhostOwner]);
    private _rounds = this.createEntityQuery([TankRound]);
    private readonly _kills: number[] = [];
    private _localOwner = NO_GHOST_OWNER;
    private _localPlayer = NO_PLAYER;
    private _winner = NO_PLAYER;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [LookSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._huds);
    }

    onUpdate(): void {
        const hud = this._huds.tryGetSingleton({hud: TanksHud}, INCLUDING_DISABLED)?.hud;
        if (hud === undefined) return;
        const config = this.world.resources.get(TanksConfig);
        this._kills.length = config.maxPlayers;
        this._kills.fill(NO_SCORE);
        this._localOwner = localGhostOwnerOf(this.world);
        this._localPlayer = NO_PLAYER;
        this._tanks.stream(SCORE_ROWS).consume(({tank, owner}) => {
            if (tank.playerNumber === NO_PLAYER || tank.playerNumber > this._kills.length) return;
            this._kills[tank.playerNumber - FIRST_PLAYER] = tank.kills;
            if (owner.connectionId === this._localOwner) this._localPlayer = tank.playerNumber;
        });
        this._winner = NO_PLAYER;
        this._rounds.stream(ROUND_ROWS).consume(({round}) => {
            this._winner = round.winnerPlayer;
        });
        this.show(hud.scores, this.scoresText(config.hud));
        this.show(hud.banner, this._winner === NO_PLAYER ? NO_TEXT : formatHudText(config.hud.winFormat, {player: this._winner}));
        this.show(hud.hint, this.hintText(config.hud));
    }

    private scoresText(hud: TanksHudConfig): string {
        const scores: string[] = [];
        for (let index = 0; index < this._kills.length; index++) {
            if (this._kills[index] !== NO_SCORE) scores.push(formatHudText(hud.scoreFormat, {player: index + FIRST_PLAYER, kills: this._kills[index]}));
        }
        return scores.join(hud.scoreSeparator);
    }

    private hintText(hud: TanksHudConfig): string {
        if (isConnectingClient(this.world)) return hud.connectingHint;
        if (!isConnectedClient(this.world)) return hud.offlineHint;
        return this._localPlayer === NO_PLAYER ? hud.spectatorHint : formatHudText(hud.playerHint, {player: this._localPlayer});
    }

    private show(entity: Entity, text: string): void {
        if (entity === NULL_ENTITY) return;
        const label = this.world.entityManager.getComponent<UiText>(entity, UiText);
        if (label !== undefined && label.text !== text) label.text = text;
    }
}
