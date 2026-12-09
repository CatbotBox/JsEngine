import {BeforeTranslationSystemGroup, INCLUDING_DISABLED, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {formatHudLines, formatHudText, UiScale} from "@jsengine/engine/ui";
import {TanksConfig, TanksPhase, TanksState} from "../../generated/config";
import {BOT_TEAM, NO_PLAYER, TankRound} from "../components";
import {playerTintOf} from "../look/playerTints";
import {currentArenaOf} from "../campaign";
import {campaignPhaseOf} from "../flow/runPhases";
import {TanksHud} from "./hudComponents";
import {HudSystem} from "./hudSystem";
import {showUiText, styleUiBox} from "./uiTexts";

const NO_TEXT = "";
const BANNER_BORDER = "double";
const NO_BORDER = "none";
const FIRST_PLAYER = 1;
const FIRST_STAGE_NUMBER = 1;
const NO_STAGE = -1;
const UNTINTED_RGB = 0;
const LINE_SEPARATOR = "\n";
const ROUND_ROWS = {read: {round: TankRound}};

const BannerKind = {
    None: 0,
    Winner: 1,
    StageIntro: 2,
    StageClear: 3,
} as const;

type BannerKind = typeof BannerKind[keyof typeof BannerKind];

export class BannerSystem extends System {
    private _huds = this.createEntityQuery([TanksHud]);
    private _rounds = this.createEntityQuery([TankRound]);
    private _winner = NO_PLAYER;
    private _shownKind: BannerKind = BannerKind.None;
    private _shownWinner = NO_PLAYER;
    private _shownStage = NO_STAGE;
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
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._huds);
    }

    onUpdate(): void {
        const hud = this._huds.tryGetSingleton({hud: TanksHud}, INCLUDING_DISABLED)?.hud;
        if (hud === undefined) return;
        const config = this.world.resources.get(TanksConfig), look = config.hud;
        this._winner = NO_PLAYER;
        this._rounds.stream(ROUND_ROWS).consume(({round}) => {
            this._winner = round.winnerPlayer;
        });
        const kind = this.kindOf(config), stage = this.world.resources.tryGet(TanksState)?.stage ?? NO_STAGE;
        if (kind !== this._shownKind || this._winner !== this._shownWinner || stage !== this._shownStage) this.compose(config, kind, stage);
        const shown = kind !== BannerKind.None;
        showUiText(this.world, hud.banner, this._text, this._rgb);
        styleUiBox(this.world, hud.banner, shown ? TextColor.packedRgb(look.panelRgb) : TextColor.DEFAULT, shown ? BANNER_BORDER : NO_BORDER, TextColor.packedRgb(this._rgb));
        const scale = this.world.entityManager.getComponent<UiScale>(hud.banner, UiScale);
        if (scale !== undefined && scale.scale !== look.bannerScale) scale.scale = look.bannerScale;
    }

    private kindOf(config: TanksConfig): BannerKind {
        const phase = campaignPhaseOf(this.world);
        if (phase === undefined) return this._winner === NO_PLAYER ? BannerKind.None : BannerKind.Winner;
        if (phase === TanksPhase.StageClear) return BannerKind.StageClear;
        const state = this.world.resources.get(TanksState);
        return phase === TanksPhase.Playing && state.phaseTimeMs < config.flow.stageIntroMs ? BannerKind.StageIntro : BannerKind.None;
    }

    private compose(config: TanksConfig, kind: BannerKind, stage: number): void {
        this._shownKind = kind;
        this._shownWinner = this._winner;
        this._shownStage = stage;
        const look = config.hud;
        switch (kind) {
            case BannerKind.None:
                this._text = NO_TEXT;
                return;
            case BannerKind.Winner:
                this._rgb = playerTintOf(config, this._winner);
                this._text = this._winner === BOT_TEAM ? look.botsWinText : formatHudText(look.winFormat, {player: this._winner});
                return;
            case BannerKind.StageIntro:
                this._rgb = playerTintOf(config, FIRST_PLAYER);
                this._text = formatHudLines(look.stageIntroLines, {stage: stage + FIRST_STAGE_NUMBER, arena: currentArenaOf(this.world).name}).join(LINE_SEPARATOR);
                return;
            case BannerKind.StageClear: {
                const state = this.world.resources.get(TanksState);
                this._rgb = look.stageClearRgb;
                this._text = formatHudLines(look.stageClearLines, {stage: stage + FIRST_STAGE_NUMBER, clearPoints: state.clearPoints, quickPoints: state.quickPoints}).join(LINE_SEPARATOR);
                return;
            }
        }
    }
}
