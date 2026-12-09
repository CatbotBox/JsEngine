import {BeforeTranslationSystemGroup, INCLUDING_DISABLED, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, localGhostOwnerOf, NO_GHOST_OWNER} from "@jsengine/engine/network";
import {TextColor} from "@jsengine/engine/rendering";
import {formatHudText, UiText} from "@jsengine/engine/ui";
import {TanksConfig} from "../../generated/config";
import {NO_PLAYER, Tank} from "../components";
import {LookSystem} from "../look/lookSystem";
import {playerTintOf} from "../look/playerTints";
import {playerKillsToWinOf} from "../campaign";
import {ScoreSlot, TanksHud} from "./hudComponents";
import {showUiText, styleUiBox, TextMemo} from "./uiTexts";

const NO_TEXT = "";
const NO_SCORE = -1;
const FIRST_PLAYER = 1;
const NO_BORDER = "none";
const SCORE_ROWS = {read: {tank: Tank, owner: GhostOwner}};
const SLOT_ROWS = {read: {slot: ScoreSlot}, write: {label: UiText}};
const LOCAL_SCORE_KEY_OFFSET = 0.5;

export class HudSystem extends System {
    private _huds = this.createEntityQuery([TanksHud]);
    private _tanks = this.createEntityQuery([Tank, GhostOwner]);
    private _slots = this.createEntityQuery([ScoreSlot, UiText]);
    private readonly _kills: number[] = [];
    private readonly _scoreTexts: TextMemo[] = [];
    private readonly _goalText = new TextMemo();
    private readonly _botScoreText = new TextMemo();
    private _botKills = NO_SCORE;
    private _config!: TanksConfig;
    private _localOwner = NO_GHOST_OWNER;
    private _localPlayer = NO_PLAYER;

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
        const config = this._config = this.world.resources.get(TanksConfig), look = config.hud, panel = TextColor.packedRgb(look.panelRgb);
        this.gatherScores(config.maxPlayers);
        this._slots.stream(SLOT_ROWS).consume(({slot, label}) => this.showScore(slot.player, label));
        if (this._botScoreText.isStale(this._botKills)) this._botScoreText.remember(this._botKills, this._botKills === NO_SCORE ? NO_TEXT : formatHudText(look.botScoreFormat, {kills: this._botKills}));
        showUiText(this.world, hud.botScore, this._botScoreText.text, config.botTint);
        styleUiBox(this.world, hud.topBar, panel, NO_BORDER, TextColor.DEFAULT);
        styleUiBox(this.world, hud.bottomBar, panel, NO_BORDER, TextColor.DEFAULT);
        const killsToWin = playerKillsToWinOf(this.world);
        if (this._goalText.isStale(killsToWin)) this._goalText.remember(killsToWin, formatHudText(look.goalFormat, {kills: killsToWin}));
        showUiText(this.world, hud.goal, this._goalText.text, look.dimTextRgb);
    }

    private gatherScores(maxPlayers: number): void {
        this._kills.length = maxPlayers;
        this._kills.fill(NO_SCORE);
        this._localOwner = localGhostOwnerOf(this.world);
        this._localPlayer = NO_PLAYER;
        this._botKills = NO_SCORE;
        this._tanks.stream(SCORE_ROWS).consume(({tank, owner}) => {
            if (tank.playerNumber === NO_PLAYER) this._botKills = Math.max(this._botKills, tank.kills);
            if (tank.playerNumber === NO_PLAYER || tank.playerNumber > this._kills.length) return;
            this._kills[tank.playerNumber - FIRST_PLAYER] = tank.kills;
            if (owner.connectionId === this._localOwner) this._localPlayer = tank.playerNumber;
        });
    }

    private showScore(player: number, label: UiText): typeof Unchanged | undefined {
        const kills = player >= FIRST_PLAYER && player <= this._kills.length ? this._kills[player - FIRST_PLAYER] : NO_SCORE;
        const look = this._config.hud, local = player === this._localPlayer, memo = this.scoreMemoOf(player);
        const key = local ? kills + LOCAL_SCORE_KEY_OFFSET : kills;
        if (memo.isStale(key)) memo.remember(key, kills === NO_SCORE ? NO_TEXT : formatHudText(local ? look.localScoreFormat : look.scoreFormat, {player, kills}));
        const text = memo.text;
        const foreground = TextColor.packedRgb(playerTintOf(this._config, player));
        if (label.text === text && label.foreground === foreground) return Unchanged;
        label.text = text;
        label.foreground = foreground;
        return undefined;
    }

    private scoreMemoOf(player: number): TextMemo {
        while (this._scoreTexts.length <= player) this._scoreTexts.push(new TextMemo());
        return this._scoreTexts[player];
    }
}
