import {BeforeTranslationSystemGroup, INCLUDING_DISABLED, NetworkRoles, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {PredictionTick} from "@jsengine/engine/network";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {Color, TextColor} from "@jsengine/engine/rendering";
import {formatHudLines, UiScale} from "@jsengine/engine/ui";
import {TanksConfig, TanksPhase, TanksState} from "../../generated/resources";
import {PlateStyle} from "../art/plateArt";
import {fineArtOf} from "../art/tanksArt";
import {mixedRgb} from "../look/pixelCanvas";
import {playerTintOf} from "../look/playerTints";
import {arenaAt, currentArenaOf, currentStageOf, playerKillsToWinOf, versusArenaIndexAt} from "../campaign";
import {campaignPhaseOf, soloPhaseOf} from "../flow/runPhases";
import {isSolo, isVersus, playsSurvival} from "../session";
import {waveNumberOf} from "../survival/survivalWaves";
import {VersusMatch, VersusPhase} from "../versus/versusComponents";
import {BotCallouts} from "./botCallouts";
import {HudLives, LAST_LIFE, NO_LIVES, TanksHud} from "./hudComponents";
import {HudSystem} from "./hudSystem";
import {soloClearLinesOf} from "./stageStarsBanner";
import {plateUiBox, plateUiText, showUiText} from "./uiTexts";

const NO_TEXT = "";
const BANNER_BORDER = "double";
const NO_BORDER = "none";
const FIRST_PLAYER = 1;
const FIRST_STAGE_NUMBER = 1;
const FIRST_ROUND_NUMBER = 1;
const LAST_COUNTDOWN_SECOND = 1;
const NO_STAGE = -1;
const NO_SECONDS = -1;
const NO_TARGET = -1;
const NO_TIME = -1;
const NO_GAINED_LIVES = 0;
const UNTINTED_RGB = Color.BLACK;
const LINE_SEPARATOR = "\n";
const CALLOUT_WHITE_SHARE = 0.6;

const BannerKind = {
    None: 0,
    Countdown: 1,
    StageIntro: 2,
    StageClear: 3,
} as const;

type BannerKind = typeof BannerKind[keyof typeof BannerKind];

export class BannerSystem extends System {
    private _huds = this.createEntityQuery([TanksHud]);
    private _matches = this.createEntityQuery([VersusMatch]);
    private _botCallouts!: BotCallouts;
    private _shownKind: BannerKind = BannerKind.None;
    private _shownStage = NO_STAGE;
    private _shownWave = NO_STAGE;
    private _shownSurvival = false;
    private _shownSeconds = NO_SECONDS;
    private _countdownRound = NO_STAGE;
    private _countdownSeconds = NO_SECONDS;
    private _shownKillsToWin = NO_TARGET;
    private _previousLives = NO_LIVES;
    private _lastLifeAtMs = NO_TIME;
    private _text = NO_TEXT;
    private _rgb = UNTINTED_RGB;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [HudSystem];
    }

    protected onCreate(): void {
        this._botCallouts = new BotCallouts(this.world);
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._huds);
    }

    onUpdate(): void {
        const hud = this._huds.tryGetSingleton({hud: TanksHud}, INCLUDING_DISABLED)?.hud;
        if (hud === undefined) return;
        const config = this.world.resources.get(TanksConfig), look = config.hud;
        const kind = this.kindOf(config), state = this.world.resources.tryGet(TanksState), stage = state?.stage ?? NO_STAGE, wave = state?.wave ?? NO_STAGE;
        const survival = playsSurvival(this.world), seconds = kind === BannerKind.Countdown ? this._countdownSeconds : NO_SECONDS;
        const killsToWin = kind === BannerKind.StageIntro ? playerKillsToWinOf(this.world) : NO_TARGET;
        if (kind !== this._shownKind || stage !== this._shownStage || wave !== this._shownWave || survival !== this._shownSurvival || seconds !== this._shownSeconds
            || killsToWin !== this._shownKillsToWin) {
            this._shownStage = stage;
            this._shownWave = wave;
            this._shownSurvival = survival;
            this._shownSeconds = seconds;
            this._shownKillsToWin = killsToWin;
            if (survival) this.composeWave(config, kind, wave);
            else this.compose(config, kind, stage);
        }
        this.showCallout(config, hud.callout, kind);
        const shown = kind !== BannerKind.None;
        showUiText(this.world, hud.banner, this._text, this._rgb);
        plateUiBox(this.world, hud.banner, PlateStyle.Badge, shown ? TextColor.packedRgb(look.panelRgb) : TextColor.DEFAULT, shown ? BANNER_BORDER : NO_BORDER, TextColor.packedRgb(this._rgb));
        const scale = this.world.entityManager.getComponent<UiScale>(hud.banner, UiScale);
        if (scale !== undefined && scale.scale !== look.bannerScale) scale.scale = look.bannerScale;
    }

    private kindOf(config: TanksConfig): BannerKind {
        const phase = campaignPhaseOf(this.world);
        if (phase === undefined) return this.versusCountdownShown() ? BannerKind.Countdown : BannerKind.None;
        if (phase === TanksPhase.StageClear) return BannerKind.StageClear;
        const introShown = phase === TanksPhase.Playing && this.world.resources.get(TanksState).phaseTimeMs < config.flow.stageIntroMs;
        return introShown ? BannerKind.StageIntro : BannerKind.None;
    }

    private showCallout(config: TanksConfig, callout: Entity, kind: BannerKind): void {
        const playing = campaignPhaseOf(this.world) === TanksPhase.Playing, phaseTimeMs = this.world.resources.tryGet(TanksState)?.phaseTimeMs ?? NO_TIME;
        this.noteLastLife(playing, phaseTimeMs, config.flow.stageIntroMs);
        if (playing && this.lastLifeShown(config, phaseTimeMs)) {
            this._botCallouts.stop();
            this.showCalloutText(callout, config.hud.lastLifeText, config.hud.lastLifeRgb);
            return;
        }
        if (kind !== BannerKind.None || soloPhaseOf(this.world) !== TanksPhase.Playing) {
            this._botCallouts.stop();
            this.showCalloutText(callout, NO_TEXT, config.hud.textRgb);
            return;
        }
        const style = this._botCallouts.styleAt(config, phaseTimeMs);
        this.showCalloutText(callout, this._botCallouts.text, style?.tint ?? config.hud.textRgb);
    }

    private showCalloutText(callout: Entity, text: string, rgb: Color): void {
        showUiText(this.world, callout, text, fineArtOf(this.world) === undefined ? rgb : mixedRgb(rgb, Color.WHITE, CALLOUT_WHITE_SHARE));
        plateUiText(this.world, callout, PlateStyle.Caption, text, rgb);
    }

    private noteLastLife(playing: boolean, phaseTimeMs: number, introMs: number): void {
        const lives = this.world.resources.tryGet(HudLives)?.lives ?? NO_LIVES;
        if (lives !== LAST_LIFE) this._lastLifeAtMs = NO_TIME;
        else if (playing && this._previousLives > LAST_LIFE) this._lastLifeAtMs = Math.max(phaseTimeMs, introMs);
        this._previousLives = lives;
    }

    private lastLifeShown(config: TanksConfig, phaseTimeMs: number): boolean {
        if (this._lastLifeAtMs === NO_TIME || phaseTimeMs < this._lastLifeAtMs) return false;
        return phaseTimeMs - this._lastLifeAtMs < config.hud.lastLifeBannerMs;
    }

    private versusCountdownShown(): boolean {
        if (!isVersus(this.world)) return false;
        const match = this._matches.tryGetSingleton({match: VersusMatch})?.match;
        if (match === undefined || match.phase !== VersusPhase.Countdown) return false;
        const ticksLeft = match.phaseEndTick - this.world.resources.getOrCreate(PredictionTick).tick;
        this._countdownRound = match.round;
        this._countdownSeconds = Math.max(LAST_COUNTDOWN_SECOND, Math.ceil(ticksLeft * this.world.loopTiming.tickDeltaMs / MS_PER_SECOND));
        return true;
    }

    private composeWave(config: TanksConfig, kind: BannerKind, wave: number): void {
        this._shownKind = kind;
        const text = config.survival.hud, values = {wave: waveNumberOf(wave), arena: currentArenaOf(this.world).name, killsToWin: this._shownKillsToWin};
        if (kind === BannerKind.StageIntro) {
            this._rgb = playerTintOf(config, FIRST_PLAYER);
            this._text = formatHudLines(text.introLines, values).join(LINE_SEPARATOR);
            return;
        }
        if (kind !== BannerKind.StageClear) {
            this._text = NO_TEXT;
            return;
        }
        const state = this.world.resources.get(TanksState), lines = formatHudLines(text.clearLines, {...values, clearPoints: state.clearPoints});
        if (state.gainedLives > NO_GAINED_LIVES) lines.push(text.extraLifeLine);
        this._rgb = config.hud.stageClearRgb;
        this._text = lines.join(LINE_SEPARATOR);
    }

    private compose(config: TanksConfig, kind: BannerKind, stage: number): void {
        this._shownKind = kind;
        this._shownStage = stage;
        const look = config.hud;
        switch (kind) {
            case BannerKind.None:
                this._text = NO_TEXT;
                return;
            case BannerKind.Countdown: {
                const freeForAll = config.freeForAll, arena = arenaAt(config, versusArenaIndexAt(config, this._countdownRound));
                this._rgb = freeForAll.hud.headingRgb;
                this._text = formatHudLines(freeForAll.hud.countdownLines, {
                    round: this._countdownRound + FIRST_ROUND_NUMBER, rounds: freeForAll.rounds, arena: arena.name, seconds: this._countdownSeconds,
                }).join(LINE_SEPARATOR);
                return;
            }
            case BannerKind.StageIntro:
                this._rgb = playerTintOf(config, FIRST_PLAYER);
                this._text = formatHudLines(look.stageIntroLines, {stage: stage + FIRST_STAGE_NUMBER, arena: currentArenaOf(this.world).name, killsToWin: this._shownKillsToWin}).join(LINE_SEPARATOR);
                return;
            case BannerKind.StageClear: {
                const state = this.world.resources.get(TanksState), values = {stage: stage + FIRST_STAGE_NUMBER, clearPoints: state.clearPoints, quickPoints: state.quickPoints};
                const lines = isSolo(this.world) ? soloClearLinesOf(look.stars, currentStageOf(this.world), state) : formatHudLines(look.stageClearLines, values);
                this._rgb = look.stageClearRgb;
                this._text = lines.join(LINE_SEPARATOR);
                return;
            }
        }
    }
}
