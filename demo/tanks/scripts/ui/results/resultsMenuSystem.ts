import {leaveCoop} from "@jsengine/engine/coop";
import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {TextColor} from "@jsengine/engine/rendering";
import {requirePrefab} from "@jsengine/engine/scene";
import {formatHudLines, writeUiText} from "@jsengine/engine/ui";
import {projectInputActionsOf} from "../../../generated/inputActions";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {GameMenu} from "@jsengine/engine/ui/gameMenu";
import {TanksConfig, TanksPhase, TanksState} from "../../../generated/config";
import type {ResultsText} from "../../../generated/config";
import {currentArenaOf} from "../../campaign";
import {campaignPhaseOf, canRetryStage, isRunOver} from "../../flow/runPhases";
import {isCoop, isSolo, playsSurvival, TANKS_CONFIG_FILE} from "../../session";
import {waveNumberOf} from "../../survival/survivalWaves";
import {requestTeamRetry} from "../../online/teamRequests";
import {runRequestsOf} from "../../flow/runTransitions";
import type {TanksRunRequests} from "../../flow/runTransitions";
import {TanksGameFlowSystem} from "../../flow/gameFlowSystem";
import {tanksProgressOf} from "../../progress/progress";
import {runHighlightText} from "../../progress/progressText";
import {TanksMenuAction, TanksMenuButton, TanksMenuHeading, TanksMenuHighlight, TanksMenuHint, TanksMenuNote} from "../menu/menuComponents";
import {backsOutThrough} from "../menu/menuBackOut";
import {ControlHintValues} from "../../hud/controlHints";
import {HudTextMemo, TextMemo} from "../../hud/uiTexts";

const RESULTS_PREFAB_FIELD = "TanksConfig.menu.resultsPrefab";
const FIRST_STAGE_NUMBER = 1;
const LINE_SEPARATOR = "\n";
const NO_HIGHLIGHT = "";

export class TanksResultsMenuSystem extends System {
    private readonly _menu = new GameMenu(this.world, TanksMenuButton);
    private readonly _hints = new ControlHintValues();
    private readonly _noteText = new TextMemo();
    private readonly _hintText = new HudTextMemo();
    private readonly _highlightText = new TextMemo();
    private _actions!: ProjectInputActions;
    private _shownPhase: TanksPhase | undefined;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TanksGameFlowSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksState);
        this.requireResourceForUpdate(TanksConfig);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const phase = campaignPhaseOf(this.world);
        if (phase === undefined || !isRunOver(phase)) {
            this.close();
            return;
        }
        if (phase !== this._shownPhase) this.open(phase);
        this.refreshTexts(phase === TanksPhase.Victory);
        if (this.world.resources.get(Input).actionPressed(this._actions.menuBack)) {
            if (backsOutThrough(this.world, this._menu, TanksMenuAction.QuitToTitle)) this.activate(TanksMenuAction.QuitToTitle);
            return;
        }
        const action = this._menu.run();
        if (action === undefined) return;
        this.activate(action);
    }

    private open(phase: TanksPhase): void {
        this._menu.open(requirePrefab(this.world.resources.get(TanksConfig).menu.resultsPrefab, RESULTS_PREFAB_FIELD, TANKS_CONFIG_FILE));
        this._noteText.forget();
        this._highlightText.forget();
        this._shownPhase = phase;
    }

    private close(): void {
        this._menu.close();
        this._shownPhase = undefined;
    }

    private activate(action: TanksMenuAction): void {
        const requests = runRequestsOf(this.world);
        if (action === TanksMenuAction.Retry) this.retry(requests);
        else if (action === TanksMenuAction.QuitToTitle) this.quitToTitle(requests);
    }

    private retry(requests: TanksRunRequests): void {
        if (isCoop(this.world)) requestTeamRetry(this.world);
        else requests.retry = true;
    }

    private quitToTitle(requests: TanksRunRequests): void {
        if (!isSolo(this.world)) leaveCoop(this.world);
        requests.returnToTitle = true;
    }

    private refreshTexts(victory: boolean): void {
        const config = this.world.resources.get(TanksConfig), state = this.world.resources.get(TanksState), hud = config.hud;
        const survival = playsSurvival(this.world), menu = this._menu, dimColor = TextColor.packedRgb(hud.dimTextRgb);
        const results: ResultsText = survival ? config.survival.hud.gameOver : victory ? hud.victory : hud.gameOver;
        if (this._noteText.isStale(state.score, state.kills)) {
            const values = {
                stage: state.stage + FIRST_STAGE_NUMBER, stages: config.stages.length, wave: waveNumberOf(state.wave), arena: currentArenaOf(this.world).name,
                kills: state.kills, score: state.score,
            };
            this._noteText.remember(state.score, formatHudLines(results.lines, values).join(LINE_SEPARATOR), state.kills);
        }
        menu.write(TanksMenuHeading, results.heading, TextColor.packedRgb(results.rgb));
        menu.write(TanksMenuNote, this._noteText.text, TextColor.packedRgb(hud.textRgb));
        menu.write(TanksMenuHint, this._hintText.formatted(hud.resultsHintFormat, this._hints.of(this.world)), dimColor);
        writeUiText(this.world, menu.buttonOf(TanksMenuAction.Retry), isSolo(this.world) && canRetryStage(state) ? hud.retryStageButton : hud.retryButton);
        const progress = tanksProgressOf(this.world);
        if (this._highlightText.isStale(progress.revision)) this._highlightText.remember(progress.revision, runHighlightText(config.records, progress));
        const highlight = this._highlightText.text;
        menu.write(TanksMenuHighlight, highlight, TextColor.packedRgb(config.records.highlightRgb));
        menu.show(TanksMenuHighlight, highlight !== NO_HIGHLIGHT);
    }
}
