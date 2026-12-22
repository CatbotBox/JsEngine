import {commandBufferOf, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {lastInputDeviceOf} from "@jsengine/engine/input";
import type {InputDevice} from "@jsengine/engine/input";
import type {HudValues} from "@jsengine/engine/ui";
import type {TextColor} from "@jsengine/engine/rendering";
import {SwarmPhase} from "../../../generated/config";
import type {ControlHints, SwarmState} from "../../../generated/config";
import {augmentsOwned} from "../../augments/augmentPicks";
import {swarmProgressOf} from "../../progress/progress";
import {titleLogoRowsOf} from "../title/titleLogo";
import {titleMenuOf, TitlePanel} from "../title/titleMenu";
import type {SwarmTitleMenu} from "../title/titleMenu";
import {fittedTitlePanel, freeTitleRows} from "../title/titlePanelFit";
import {statsPanelLines} from "../title/statsPanel";
import {SwarmTitleAction} from "../title/titleComponents";
import {hintValuesFor} from "../../input/controlHints";
import {controlHintsOf} from "../../input/controls/reboundHints";
import {quitConfirmArmed} from "../../flow/quitConfirm";
import type {SwarmHud} from "./hudComponents";
import {augmentChoiceLines, howToPlayLines, promptLinesOf, titleLines, waveLines} from "./bannerLines";
import {stateValues} from "./hudValues";
import type {HudFrame} from "./hudValues";
import {highScoreModeNow, titleScoreTableLines, titleScreenRows, titleTableRows} from "./hudScoreTables";
import {HudGameOver} from "./hudGameOver";
import {HudTitleSelection} from "./hudTitleSelection";
import {paintLabel, showLabelText} from "./hudLabels";

const UNSHOWN = -1;
const NO_TEXT = "";
const LINE_SEPARATOR = "\n";
const CHOICE_SEPARATOR = ",";
const CHOICES_KEY_SEPARATOR = "|";
const BANNER_SHOWN = true;
const BANNER_HIDDEN = false;
const SELECTION_HIDDEN = false;
const PROMPT_SHOWN = true;
const PROMPT_HIDDEN = false;
const LOGO_SHOWN = true;
const GAME_OVER_SHOWN = true;
const GAME_OVER_HIDDEN = false;

type BannerKind = "none" | "title" | "wave" | "augmentChoice" | "gameOver";

function bannerOf(state: SwarmState): BannerKind {
    if (state.phase === SwarmPhase.Title) return "title";
    if (state.phase === SwarmPhase.GameOver) return "gameOver";
    if (state.phase === SwarmPhase.Choosing) return "augmentChoice";
    if (state.phase === SwarmPhase.Playing && state.intermissionRemainingMs > 0) return "wave";
    return "none";
}

function startsOnConfirm(menu: SwarmTitleMenu): boolean {
    return menu.focused === undefined || menu.focused === SwarmTitleAction.Play;
}

export class HudBanner {
    private _banner: Entity = NULL_ENTITY;
    private _titlePanel: Entity = NULL_ENTITY;
    private _logo: Entity = NULL_ENTITY;
    private _logoShown = LOGO_SHOWN;
    private readonly _selection = new HudTitleSelection();
    private readonly _gameOver = new HudGameOver();
    private _shownBanner: BannerKind | undefined;
    private _shownBannerWave = UNSHOWN;
    private _shownBannerPilot: string | undefined;
    private _shownBannerShip: string | undefined;
    private _shownBannerDifficulty: string | undefined;
    private _shownChoices = NO_TEXT;
    private _shownBannerDevice: InputDevice | undefined;
    private _shownHints: ControlHints | undefined;

    public bindTo(hud: SwarmHud | undefined): void {
        const banner = hud?.banner ?? NULL_ENTITY, selection = hud?.selection ?? NULL_ENTITY, gameOver = hud?.gameOver ?? NULL_ENTITY;
        if (banner === this._banner && selection === this._selection.root && gameOver === this._gameOver.root) return;
        this._banner = banner;
        this._titlePanel = hud?.titlePanel ?? NULL_ENTITY;
        this._logo = hud?.titleLogo ?? NULL_ENTITY;
        this._logoShown = LOGO_SHOWN;
        this._selection.bindTo(hud);
        this._gameOver.bindTo(hud);
        this._shownBanner = undefined;
    }

    public refresh(world: World, frame: HudFrame): void {
        const state = frame.state, swarmConfig = frame.swarmConfig, pilot = frame.pilot, names = frame.names, options = frame.options;
        const banner = bannerOf(state);
        const choices = this.choicesKeyOf(world, banner, frame), device = lastInputDeviceOf(world), controlHints = controlHintsOf(world);
        if (banner === this._shownBanner && state.wave === this._shownBannerWave && pilot === this._shownBannerPilot && names.ship === this._shownBannerShip
            && names.difficulty === this._shownBannerDifficulty && choices === this._shownChoices && device === this._shownBannerDevice && controlHints === this._shownHints) return;
        this._shownBanner = banner;
        this._shownBannerWave = state.wave;
        this._shownBannerPilot = pilot;
        this._shownBannerShip = names.ship;
        this._shownBannerDifficulty = names.difficulty;
        this._shownChoices = choices;
        this._shownBannerDevice = device;
        this._shownHints = controlHints;
        const config = swarmConfig.hud, hints = hintValuesFor(controlHints, device), quitArmed = quitConfirmArmed(world);
        const values = {...hints, ...stateValues(state, pilot, names)};
        const showsSelection = banner === "title" && options !== undefined && this._selection.root !== NULL_ENTITY;
        switch (banner) {
            case "title": {
                if (showsSelection) this.showTitleMenu(world, frame, hints, quitArmed);
                else this.showBanner(world, config.title.color, titleLines(config.title, values, promptLinesOf(config.title.promptLines, config.quitConfirm.titlePromptLines, quitArmed, values), titleScoreTableLines(world, swarmConfig, options, hints)));
                break;
            }
            case "wave":
                this.showBanner(world, config.wave.color, waveLines(config.wave, swarmConfig, state, values));
                break;
            case "augmentChoice":
                this.showBanner(world, config.augmentChoice.color, augmentChoiceLines(swarmConfig, state, frame.ownedPicks, values, controlHints, device));
                break;
            case "gameOver": {
                this.setBannerShown(world, BANNER_HIDDEN);
                this._gameOver.show(world, frame, values, promptLinesOf(config.gameOver.promptLines, config.quitConfirm.gameOverPromptLines, quitArmed, values));
                break;
            }
            case "none":
                this.setBannerShown(world, BANNER_HIDDEN);
                break;
        }
        this._gameOver.setShown(world, banner === "gameOver" ? GAME_OVER_SHOWN : GAME_OVER_HIDDEN);
        if (!showsSelection) this._selection.setShown(world, SELECTION_HIDDEN, PROMPT_HIDDEN);
    }

    private showTitleMenu(world: World, frame: HudFrame, hints: HudValues, quitArmed: boolean): void {
        const swarmConfig = frame.swarmConfig, title = swarmConfig.hud.title, menu = titleMenuOf(world);
        const panelLines = this.titlePanelLines(world, frame, menu, hints);
        if (panelLines === undefined) {
            this.setBannerShown(world, BANNER_HIDDEN);
            this.setLogoShown(world, LOGO_SHOWN);
        } else {
            const fitted = fittedTitlePanel(panelLines, this.freeTitleRows(world), titleLogoRowsOf(swarmConfig.hud.logo, titleScreenRows(world)));
            this.showBanner(world, title.color, fitted.lines);
            this.setLogoShown(world, fitted.logoShown);
        }
        this._selection.show(world, swarmConfig, hints, quitArmed, startsOnConfirm(menu));
        this._selection.setShown(world, panelLines === undefined, PROMPT_SHOWN);
    }

    private titlePanelLines(world: World, frame: HudFrame, menu: SwarmTitleMenu, hints: HudValues): string[] | undefined {
        if (menu.panel === TitlePanel.HowToPlay) return howToPlayLines(frame.swarmConfig, hints);
        if (menu.panel === TitlePanel.Stats) return statsPanelLines(frame.swarmConfig, swarmProgressOf(world), menu.statsPage, hints);
        return titleScoreTableLines(world, frame.swarmConfig, frame.options, hints);
    }

    private choicesKeyOf(world: World, banner: BannerKind, frame: HudFrame): string {
        const state = frame.state;
        if (banner === "augmentChoice") {
            return [state.augmentChoices.join(CHOICE_SEPARATOR), augmentsOwned(frame.ownedPicks), state.rerolls].join(CHOICES_KEY_SEPARATOR);
        }
        const revision = swarmProgressOf(world).revision, quitArmed = quitConfirmArmed(world);
        if (banner === "title") {
            if (frame.options === undefined) return String(quitArmed);
            const menu = titleMenuOf(world);
            return [menu.ship, menu.difficulty, menu.panel, menu.statsPage, startsOnConfirm(menu), revision, titleTableRows(world, frame.swarmConfig), this.freeTitleRows(world), quitArmed].join(CHOICES_KEY_SEPARATOR);
        }
        if (banner === "gameOver") return [revision, highScoreModeNow(world), state.customRun, quitArmed, frame.columns, frame.rows].join(CHOICES_KEY_SEPARATOR);
        return NO_TEXT;
    }

    private showBanner(world: World, color: TextColor, lines: readonly string[]): void {
        paintLabel(world, this._banner, color);
        showLabelText(world, this._banner, lines.join(LINE_SEPARATOR));
        this.setBannerShown(world, BANNER_SHOWN);
    }

    private freeTitleRows(world: World): number {
        return freeTitleRows(world, this._titlePanel, [this._banner, this._logo, this._selection.root], titleScreenRows(world));
    }

    private setLogoShown(world: World, shown: boolean): void {
        if (this._logo === NULL_ENTITY || shown === this._logoShown) return;
        this._logoShown = shown;
        commandBufferOf(world).setEnabledState(this._logo, shown);
    }

    private setBannerShown(world: World, shown: boolean): void {
        if (this._banner !== NULL_ENTITY) commandBufferOf(world).setEnabledState(this._banner, shown);
    }
}
