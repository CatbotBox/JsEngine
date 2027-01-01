import {BeforeTranslationSystemGroup, INCLUDING_DISABLED, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, localGhostOwnerOf, NO_GHOST_OWNER} from "@jsengine/engine/network";
import type {Color} from "@jsengine/engine/rendering";
import {TextColor} from "@jsengine/engine/rendering";
import {formatHudText, UiText} from "@jsengine/engine/ui";
import {TanksConfig, TanksState} from "../../generated/resources";
import type {TanksHudConfig} from "../../generated/resources";
import {PlateStyle} from "../art/plateArt";
import {NO_PLAYER, Tank} from "../components";
import {LookSystem} from "../look/lookSystem";
import {playerTintOf} from "../look/playerTints";
import {botTeamKillsToWinOf, playerKillsToWinOf} from "../campaign";
import {isCoop, isSolo, isVersus, playsSurvival} from "../session";
import {HudLives, LAST_LIFE, NO_LIVES, ScoreSlot, TanksHud} from "./hudComponents";
import {showUiText, plateUiBox, TextMemo} from "./uiTexts";

const NO_TEXT = "";
const NO_SCORE = -1;
const NO_TARGET = -1;
const FIRST_PLAYER = 1;
const NO_BORDER = "none";
const SCORE_ROWS = {read: {tank: Tank, owner: GhostOwner}};
const SLOT_ROWS = {read: {slot: ScoreSlot}, write: {label: UiText}};
const LOCAL_SCORE_KEY_OFFSET = 0.5;
const MODE_KEY_STRIDE = 1000;

const NO_BOTS_LEFT = 0;
const NO_LIVES_LEFT = 0;

const HudMode = {
    Waiting: 0,
    Solo: 1,
    Coop: 2,
    Versus: 3,
    Survival: 4,
    CoopSurvival: 5,
} as const;

type HudMode = typeof HudMode[keyof typeof HudMode];

function isSurvivalMode(mode: HudMode): boolean {
    return mode === HudMode.Survival || mode === HudMode.CoopSurvival;
}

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
    private _mode: HudMode = HudMode.Waiting;
    private _playerTarget = NO_TARGET;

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
        const mode = this._mode = this.hudModeNow();
        plateUiBox(this.world, hud.topBar, PlateStyle.Bar, panel, NO_BORDER, TextColor.DEFAULT);
        plateUiBox(this.world, hud.bottomBar, PlateStyle.Bar, panel, NO_BORDER, TextColor.DEFAULT);
        const shownLives = this.world.resources.getOrCreate(HudLives);
        shownLives.lives = NO_LIVES;
        if (mode === HudMode.Versus) return;
        this.gatherScores(config.maxPlayers);
        this._playerTarget = mode === HudMode.Solo || mode === HudMode.Coop ? playerKillsToWinOf(this.world) : NO_TARGET;
        this._slots.stream(SLOT_ROWS).consume(({slot, label}) => this.showScore(slot.player, label));
        const botTarget = mode === HudMode.Solo || mode === HudMode.Coop ? botTeamKillsToWinOf(this.world) : NO_TARGET;
        const lives = shownLives.lives = this.livesLeft(botTarget);
        const botKey = isSurvivalMode(mode) ? this.botsLeft() : this._botKills, botSecondKey = botTarget * MODE_KEY_STRIDE + mode;
        if (this._botScoreText.isStale(botKey, botSecondKey)) this._botScoreText.remember(botKey, this.botScoreText(look, botTarget, lives), botSecondKey);
        showUiText(this.world, hud.botScore, this._botScoreText.text, this.botScoreRgb(config, lives));
        this.showGoal(hud, look, lives);
    }

    private livesLeft(botTarget: number): number {
        if (isSurvivalMode(this._mode)) return this.world.resources.get(TanksState).lives;
        if (botTarget === NO_TARGET || this._botKills === NO_SCORE) return NO_LIVES;
        return Math.max(NO_LIVES_LEFT, botTarget - this._botKills);
    }

    private botScoreRgb(config: TanksConfig, lives: number): Color {
        if (isSurvivalMode(this._mode)) return config.botTint;
        return lives === LAST_LIFE ? config.hud.lastLifeRgb : config.hud.textRgb;
    }

    private hudModeNow(): HudMode {
        if (playsSurvival(this.world)) return isCoop(this.world) ? HudMode.CoopSurvival : HudMode.Survival;
        if (isSolo(this.world)) return HudMode.Solo;
        if (isCoop(this.world)) return HudMode.Coop;
        return isVersus(this.world) ? HudMode.Versus : HudMode.Waiting;
    }

    private botsLeft(): number {
        const state = this.world.resources.get(TanksState);
        return Math.max(NO_BOTS_LEFT, state.waveBots - state.stageKills);
    }

    private botScoreText(look: TanksHudConfig, botTarget: number, lives: number): string {
        if (isSurvivalMode(this._mode)) return formatHudText(this._config.survival.hud.botsLeftFormat, {bots: this.botsLeft()});
        if (this._botKills === NO_SCORE) return NO_TEXT;
        if (botTarget === NO_TARGET) return formatHudText(look.botScoreFormat, {kills: this._botKills});
        return formatHudText(look.livesFormat, {lives});
    }

    private showGoal(hud: Readonly<TanksHud>, look: TanksHudConfig, livesLeft: number): void {
        const mode = this._mode, state = this.world.resources.get(TanksState);
        const score = mode === HudMode.Solo || mode === HudMode.Coop || isSurvivalMode(mode) ? state.score : NO_SCORE;
        const teamKills = mode === HudMode.Coop ? state.stageKills : NO_SCORE;
        const lives = isSurvivalMode(mode) ? state.lives : NO_SCORE;
        const key = score * MODE_KEY_STRIDE + mode, secondKey = (teamKills * MODE_KEY_STRIDE + this._playerTarget) * MODE_KEY_STRIDE + lives;
        if (this._goalText.isStale(key, secondKey)) this._goalText.remember(key, this.goalText(look, score, teamKills, lives), secondKey);
        showUiText(this.world, hud.goal, this._goalText.text, isSurvivalMode(mode) && livesLeft === LAST_LIFE ? look.lastLifeRgb : look.textRgb);
    }

    private goalText(look: TanksHudConfig, score: number, teamKills: number, lives: number): string {
        switch (this._mode) {
            case HudMode.Survival:
            case HudMode.CoopSurvival:
                return formatHudText(this._config.survival.hud.goalFormat, {lives, score});
            case HudMode.Solo:
                return formatHudText(look.runScoreFormat, {score});
            case HudMode.Coop:
                return formatHudText(this._config.coop.hud.goalFormat, {kills: teamKills, target: this._playerTarget, score});
            case HudMode.Versus:
            case HudMode.Waiting:
                return NO_TEXT;
        }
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
        const local = player === this._localPlayer, memo = this.scoreMemoOf(player), target = this._playerTarget * MODE_KEY_STRIDE + this._mode;
        const key = local ? kills + LOCAL_SCORE_KEY_OFFSET : kills;
        if (memo.isStale(key, target)) memo.remember(key, this.scoreText(player, kills, local), target);
        const text = memo.text;
        const foreground = TextColor.packedRgb(playerTintOf(this._config, player));
        if (label.text === text && label.foreground === foreground) return Unchanged;
        label.text = text;
        label.foreground = foreground;
        return undefined;
    }

    private scoreText(player: number, kills: number, local: boolean): string {
        const look = this._config.hud;
        if (kills === NO_SCORE) return NO_TEXT;
        switch (this._mode) {
            case HudMode.Solo:
                return formatHudText(look.soloScoreFormat, {player, kills, killsToWin: this._playerTarget});
            case HudMode.Coop:
            case HudMode.CoopSurvival:
                return formatHudText(local ? this._config.coop.hud.localPlayerFormat : this._config.coop.hud.playerFormat, {player, kills});
            default:
                return formatHudText(local ? look.localScoreFormat : look.scoreFormat, {player, kills});
        }
    }

    private scoreMemoOf(player: number): TextMemo {
        while (this._scoreTexts.length <= player) this._scoreTexts.push(new TextMemo());
        return this._scoreTexts[player];
    }
}
