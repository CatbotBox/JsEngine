import {leaveCoop} from "@jsengine/engine/coop";
import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {formatHudText, UiInteractable} from "@jsengine/engine/ui";
import {projectInputActionsOf} from "../../../generated/inputActions";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {TanksConfig, TanksState} from "../../../generated/config";
import {currentArenaOf} from "../../campaign";
import {isCoop, isSolo, isVersus, playsCampaign, playsSurvival} from "../../session";
import {waveNumberOf} from "../../survival/survivalWaves";
import {VersusMatch, VersusPhase} from "../../versus/versusComponents";
import {isInPlay} from "../../flow/runPhases";
import {runRequestsOf} from "../../flow/runTransitions";
import {TanksGameFlowSystem} from "../../flow/gameFlowSystem";
import {SimulationFreezeSystem} from "../../flow/freezeSystem";
import {TanksMenuAction, TanksMenuButton, TanksMenuHint, TanksMenuNote} from "../menu/menuComponents";
import {MenuNavigator} from "../menu/menuNavigator";
import {MenuSound, playChoiceSound, playMenuSound} from "../menu/menuSounds";
import {destroyMenuEntities, showMenuText, spawnMenuPrefab} from "../menu/spawnedMenus";
import {canQuitGame, quitGameIfPossible} from "../../quitting";
import {ControlHintValues} from "../../hud/controlHints";
import {HudTextMemo, TextMemo} from "../../hud/uiTexts";
import {openTanksSettings, tanksSettingsOpen} from "../settings/settingsMenu";
import {TanksPauseMenu} from "./pauseMenuComponents";

const PAUSE_PREFAB_FIELD = "TanksConfig.menu.pausePrefab";
const FIRST_STAGE_NUMBER = 1;
const HIDDEN = false;
const LINE_SEPARATOR = "\n";
const RESTART_BUTTON_ROWS = {read: {button: TanksMenuButton}, write: {interactable: UiInteractable}};

export class TanksPauseMenuSystem extends System {
    private _buttons = this.createEntityQuery([TanksMenuButton, UiInteractable]);
    private _matches = this.createEntityQuery([VersusMatch]);
    private readonly _menu = new MenuNavigator();
    private readonly _hints = new ControlHintValues();
    private readonly _noteText = new TextMemo();
    private readonly _hintText = new HudTextMemo();
    private _actions!: ProjectInputActions;
    private _open = false;
    private _restartAllowed = true;
    private _settingsWereOpen = false;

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
        if (this._open) this.runMenu(state, input);
        else if (this.canPause() && !state.paused && input.actionPressed(this._actions.pause)) this.open(state);
    }

    private canPause(): boolean {
        if (!isInPlay(this.world)) return false;
        return !isVersus(this.world) || this._matches.tryGetSingleton({match: VersusMatch})?.match.phase !== VersusPhase.MatchOver;
    }

    private open(state: TanksState): void {
        const spawned = spawnMenuPrefab(this.world, this.world.resources.get(TanksConfig).menu.pausePrefab, PAUSE_PREFAB_FIELD);
        if (!canQuitGame(this.world)) commandBufferOf(this.world).setEnabledState(spawned.rootComponent(TanksPauseMenu).quitGame, HIDDEN);
        this._menu.bind(spawned.root, spawned.entities, TanksMenuAction.Resume);
        this._noteText.forget();
        this._open = true;
        state.paused = isSolo(this.world);
    }

    private runMenu(state: TanksState, input: Input): void {
        if (!this.canPause()) {
            this.resume(state);
            return;
        }
        const settingsOpen = tanksSettingsOpen(this.world), settingsClosed = this._settingsWereOpen && !settingsOpen;
        this._settingsWereOpen = settingsOpen;
        if (settingsOpen) return;
        if (settingsClosed) this._menu.focus(this.world, TanksMenuAction.Settings);
        if (input.actionPressed(this._actions.pause) || input.actionPressed(this._actions.menuBack)) {
            playMenuSound(this.world, MenuSound.Back);
            this.resume(state);
            return;
        }
        this.refreshNote(state);
        this.refreshRestart();
        const action = this._menu.chosenAction(this.world, input, this._actions);
        if (action === undefined) return;
        playChoiceSound(this.world, action);
        this.activate(action, state);
    }

    private activate(action: TanksMenuAction, state: TanksState): void {
        switch (action) {
            case TanksMenuAction.Resume:
                this.resume(state);
                return;
            case TanksMenuAction.RestartStage:
                if (!this._restartAllowed) return;
                runRequestsOf(this.world).restartStage = true;
                this.close();
                return;
            case TanksMenuAction.QuitToTitle:
                this.resume(state);
                if (!isSolo(this.world)) leaveCoop(this.world);
                runRequestsOf(this.world).returnToTitle = true;
                return;
            case TanksMenuAction.QuitGame:
                quitGameIfPossible(this.world);
                return;
            case TanksMenuAction.Settings:
                openTanksSettings(this.world, this._menu.root);
                return;
        }
    }

    private resume(state: TanksState): void {
        this.close();
        state.paused = false;
    }

    private close(): void {
        destroyMenuEntities(this.world, this._menu.spawnedEntities);
        this._menu.unbind();
        this._open = false;
    }

    private refreshNote(state: TanksState): void {
        const config = this.world.resources.get(TanksConfig), hud = config.hud, campaign = playsCampaign(this.world);
        if (playsSurvival(this.world)) this.rememberWaveNote(config, state);
        else if (campaign) this.rememberStageNote(config, state);
        const note = campaign ? this._noteText.text : hud.onlinePauseNote;
        showMenuText(this.world, this._menu.spawnedEntities, TanksMenuNote, note, hud.dimTextRgb);
        showMenuText(this.world, this._menu.spawnedEntities, TanksMenuHint, this._hintText.formatted(hud.pauseHintFormat, this._hints.of(this.world)), hud.dimTextRgb);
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

    private refreshRestart(): void {
        this._restartAllowed = isSolo(this.world) && !playsSurvival(this.world);
        this._buttons.stream(RESTART_BUTTON_ROWS).consume(({button, interactable}) => {
            const disabled = button.action === TanksMenuAction.RestartStage && !this._restartAllowed;
            if (interactable.disabled === disabled) return Unchanged;
            interactable.disabled = disabled;
            return undefined;
        });
    }
}
