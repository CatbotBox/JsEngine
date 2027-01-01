import {NULL_ENTITY} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {hintValuesFor, lastInputDeviceOf} from "@jsengine/engine/input";
import {formatHudLines} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import {SwarmPhase} from "../../../generated/resources";
import type {SwarmState} from "../../../generated/resources";
import {controlHintsOf} from "../../input/controls/reboundHints";
import {quitConfirmArmed} from "../../flow/quitConfirm";
import {runResultRevisionOf} from "../../progress/onlineScores";
import {swarmProgressOf} from "../../progress/progress";
import {drawsInCells, uncoveredSpaceOf, uncoveredWidthPxOf} from "../look/uiSpace";
import {SwarmTitleAction} from "../title/titleComponents";
import {controlColumns} from "../title/titleInfo";
import {titleMenuOf} from "../title/titleMenu";
import {AugmentChoiceView} from "./augmentChoiceView";
import {ChangeWatch} from "./changeWatch";
import type {SwarmHud} from "./hudComponents";
import {HudGameOver} from "./hudGameOver";
import {paintLabel, showNode, showOptionalLines} from "./hudLabels";
import {highScoreModeNow} from "./hudScoreTables";
import {HudTitle} from "./hudTitle";
import {stateValues} from "./hudValues";
import type {HudFrame} from "./hudValues";
import {bossWarningLines, waveBodyLines} from "./waveBanner";

const BLANK_LINE = "";
const NO_LINES: readonly string[] = [];

type BannerKind = "none" | "title" | "wave" | "augmentChoice" | "gameOver";

interface BannerText {
    readonly title: readonly string[];
    readonly body: readonly string[];
    readonly note: readonly string[];
}

function bannerOf(state: SwarmState): BannerKind {
    if (state.phase === SwarmPhase.Title) return "title";
    if (state.phase === SwarmPhase.GameOver) return "gameOver";
    if (state.phase === SwarmPhase.Choosing) return "augmentChoice";
    if (state.phase === SwarmPhase.Playing && state.intermissionRemainingMs > 0) return "wave";
    return "none";
}

function startsOnConfirm(world: World): boolean {
    const focused = titleMenuOf(world).focused;
    return focused === undefined || focused === SwarmTitleAction.Play;
}

export class HudBanner {
    private _hud: SwarmHud | undefined;
    private readonly _title = new HudTitle();
    private readonly _choice = new AugmentChoiceView();
    private readonly _gameOver = new HudGameOver();
    private readonly _watch = new ChangeWatch();

    public bindTo(hud: SwarmHud | undefined): void {
        if (hud?.hud === this._hud?.hud && hud?.banner === this._hud?.banner) return;
        this._hud = hud;
        this._title.bindTo(hud);
        this._choice.bindTo(hud?.augmentChoice ?? NULL_ENTITY);
        this._gameOver.bindTo(hud);
        this._watch.forget();
    }

    public refresh(world: World, frame: HudFrame): void {
        const {state, swarmConfig} = frame, config = swarmConfig.hud, banner = bannerOf(state), quitArmed = quitConfirmArmed(world);
        this.watchChanges(world, frame, banner, quitArmed);
        if (!this._watch.takeChanged() || this._hud === undefined) return;
        const device = lastInputDeviceOf(world), controlHints = controlHintsOf(world), hints = hintValuesFor(controlHints, device);
        const values = {...hints, ...stateValues(state, frame.pilot, frame.names)};
        const showsSelection = banner === "title" && frame.options !== undefined && this._title.hasSelection;
        if (showsSelection) this._title.show(world, frame, hints, quitArmed, startsOnConfirm(world));
        else this.showBanner(world, this._hud, frame, this.bannerText(frame, banner, values, quitArmed));
        if (banner === "augmentChoice") this._choice.show(world, frame, values, controlHints, device);
        if (banner === "gameOver") this._gameOver.show(world, frame, values, formatHudLines(quitArmed ? config.quitConfirm.gameOverPromptLines : config.gameOver.promptLines, values));
        this._choice.setShown(world, banner === "augmentChoice");
        this._gameOver.setShown(world, banner === "gameOver");
    }

    private bannerText(frame: HudFrame, banner: BannerKind, values: HudValues, quitArmed: boolean): BannerText | undefined {
        const {state, swarmConfig} = frame, {wave, title, quitConfirm} = swarmConfig.hud;
        if (banner === "wave") return {title: formatHudLines(wave.lines, values), body: waveBodyLines(swarmConfig, state, values), note: bossWarningLines(swarmConfig, state.wave)};
        if (banner !== "title") return undefined;
        const [keys, effects] = controlColumns(swarmConfig, values), prompt = formatHudLines(quitArmed ? quitConfirm.titlePromptLines : title.promptLines, values);
        return {title: NO_LINES, body: [...keys.lines.map((key, row) => key + effects.lines[row]), BLANK_LINE, ...prompt], note: NO_LINES};
    }

    private showBanner(world: World, hud: SwarmHud, frame: HudFrame, text: BannerText | undefined): void {
        showNode(world, hud.banner, text !== undefined);
        if (text === undefined) return;
        const {wave, colors} = frame.swarmConfig.hud;
        paintLabel(world, hud.bannerTitle, wave.color);
        showOptionalLines(world, hud.bannerTitle, text.title);
        paintLabel(world, hud.bannerBody, colors.text);
        showOptionalLines(world, hud.bannerBody, text.body);
        paintLabel(world, hud.bannerNote, colors.danger);
        showOptionalLines(world, hud.bannerNote, text.note);
    }

    private watchChanges(world: World, frame: HudFrame, banner: BannerKind, quitArmed: boolean): void {
        const watch = this._watch, state = frame.state;
        for (const value of [banner, state.wave, frame.pilot, frame.names.ship, frame.names.difficulty, state.customRun, lastInputDeviceOf(world), controlHintsOf(world),
            quitArmed, drawsInCells(world), frame.columns, frame.rows]) watch.see(value);
        if (banner === "augmentChoice") for (const value of [state.augmentChoices.join(), frame.ownedPicks, state.rerolls, uncoveredWidthPxOf(world, this._hud?.hud ?? NULL_ENTITY)]) watch.see(value);
        if (banner !== "title" && banner !== "gameOver") return;
        watch.see(swarmProgressOf(world).revision);
        watch.see(highScoreModeNow(world));
        watch.see(runResultRevisionOf(world));
        if (banner === "gameOver") watch.see(this._gameOver.raisedPanelRows(world));
        if (banner !== "title" || frame.options === undefined) return;
        const menu = titleMenuOf(world), space = uncoveredSpaceOf(world);
        for (const value of [menu.ship, menu.difficulty, menu.panel, menu.statsPage, startsOnConfirm(world), space.columns, space.rows]) watch.see(value);
    }
}
