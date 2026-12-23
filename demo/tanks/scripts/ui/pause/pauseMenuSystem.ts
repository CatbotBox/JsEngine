import {leaveCoop} from "@jsengine/engine/coop";
import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {quitWhereOffered} from "@jsengine/engine/hostWindow";
import {Input} from "@jsengine/engine/input";
import {TextColor} from "@jsengine/engine/rendering";
import {requirePrefab} from "@jsengine/engine/scene";
import {formatHudText} from "@jsengine/engine/ui";
import {projectInputActionsOf} from "../../../generated/inputActions";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {GameMenu} from "@jsengine/engine/ui/gameMenu";
import {TanksConfig, TanksState} from "../../../generated/config";
import {currentArenaOf} from "../../campaign";
import {isCoop, isSolo, isVersus, playsCampaign, playsSurvival, TANKS_CONFIG_FILE} from "../../session";
import {waveNumberOf} from "../../survival/survivalWaves";
import {VersusMatch, VersusPhase} from "../../versus/versusComponents";
import {isInPlay} from "../../flow/runPhases";
import {runRequestsOf} from "../../flow/runTransitions";
import {TanksGameFlowSystem} from "../../flow/gameFlowSystem";
import {SimulationFreezeSystem} from "../../flow/freezeSystem";
import {TanksMenuAction, TanksMenuButton, TanksMenuHint, TanksMenuNote} from "../menu/menuComponents";
import {ControlHintValues} from "../../hud/controlHints";
import {HudTextMemo, TextMemo} from "../../hud/uiTexts";
import {openTanksSettings} from "../settings/settingsMenu";

const PAUSE_PREFAB_FIELD = "TanksConfig.menu.pausePrefab";
const FIRST_STAGE_NUMBER = 1;
const LINE_SEPARATOR = "\n";

export class TanksPauseMenuSystem extends System {
    private _matches = this.createEntityQuery([VersusMatch]);
    private readonly _menu = new GameMenu(this.world, TanksMenuButton);
    private readonly _hints = new ControlHintValues();
    private readonly _noteText = new TextMemo();
    private readonly _hintText = new HudTextMemo();
    private _actions!: ProjectInputActions;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TanksGameFlowSystem, SimulationFreezeSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksState);
        this.requireResourceForUpdate(TanksConfig);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const state = this.world.resources.get(TanksState), input = this.world.resources.get(Input);
        if (this._menu.isOpen) this.runMenu(state);
        else if (this.canPause() && !state.paused && input.actionPressed(this._actions.pause)) this.open(state);
    }

    private canPause(): boolean {
        if (!isInPlay(this.world)) return false;
        return !isVersus(this.world) || this._matches.tryGetSingleton({match: VersusMatch})?.match.phase !== VersusPhase.MatchOver;
    }

    private open(state: TanksState): void {
        this._menu.open(requirePrefab(this.world.resources.get(TanksConfig).menu.pausePrefab, PAUSE_PREFAB_FIELD, TANKS_CONFIG_FILE));
        this._noteText.forget();
        state.paused = isSolo(this.world);
    }

    private runMenu(state: TanksState): void {
        if (!this.canPause()) {
            this.resume(state);
            return;
        }
        this.refreshNote(state);
        this._menu.disable(TanksMenuAction.RestartStage, !isSolo(this.world) || playsSurvival(this.world));
        const action = this._menu.run(TanksMenuAction.Resume);
        if (action === undefined) return;
        this.activate(action, state);
    }

    private activate(action: TanksMenuAction, state: TanksState): void {
        switch (action) {
            case TanksMenuAction.Resume:
                this.resume(state);
                return;
            case TanksMenuAction.RestartStage:
                runRequestsOf(this.world).restartStage = true;
                this._menu.close();
                return;
            case TanksMenuAction.QuitToTitle:
                this.resume(state);
                if (!isSolo(this.world)) leaveCoop(this.world);
                runRequestsOf(this.world).returnToTitle = true;
                return;
            case TanksMenuAction.QuitGame:
                quitWhereOffered(this.world);
                return;
            case TanksMenuAction.Settings:
                openTanksSettings(this.world);
                return;
        }
    }

    private resume(state: TanksState): void {
        this._menu.close();
        state.paused = false;
    }

    private refreshNote(state: TanksState): void {
        const config = this.world.resources.get(TanksConfig), hud = config.hud, campaign = playsCampaign(this.world);
        if (playsSurvival(this.world)) this.rememberWaveNote(config, state);
        else if (campaign) this.rememberStageNote(config, state);
        const note = campaign ? this._noteText.text : hud.onlinePauseNote;
        const color = TextColor.packedRgb(hud.dimTextRgb);
        this._menu.write(TanksMenuNote, note, color);
        this._menu.write(TanksMenuHint, this._hintText.formatted(hud.pauseHintFormat, this._hints.of(this.world)), color);
    }

    private rememberStageNote(config: TanksConfig, state: TanksState): void {
        const stage = state.stage + FIRST_STAGE_NUMBER, stages = config.stages.length;
        if (!this._noteText.isStale(stage, stages)) return;
        const stageNote = formatHudText(config.hud.pausedNoteFormat, {stage, stages, arena: currentArenaOf(this.world).name});
        this._noteText.remember(stage, this.withCoopNote(config, stageNote), stages);
    }

    private rememberWaveNote(config: TanksConfig, state: TanksState): void {
        const wave = waveNumberOf(state.wave), lives = state.lives;
        if (!this._noteText.isStale(wave, lives)) return;
        const waveNote = formatHudText(config.survival.hud.pausedNoteFormat, {wave, lives, arena: currentArenaOf(this.world).name});
        this._noteText.remember(wave, this.withCoopNote(config, waveNote), lives);
    }

    private withCoopNote(config: TanksConfig, note: string): string {
        return isCoop(this.world) ? note + LINE_SEPARATOR + config.coop.hud.pauseNote : note;
    }
}
