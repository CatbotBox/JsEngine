import {isCoopMenuOpen} from "@jsengine/engine/coop/menu";
import {BeforeTranslationSystemGroup, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {resetGameSettings, SettingRowsSystem} from "@jsengine/engine/gameSettings";
import {actionStepWithoutKeyDown, Input} from "@jsengine/engine/input";
import {requirePrefab} from "@jsengine/engine/scene";
import {writeUiText} from "@jsengine/engine/ui";
import {cueMenu, GameMenu, MenuAxis, MenuCue, MenuStep} from "@jsengine/engine/ui/gameMenu";
import {projectInputActionsOf} from "../../../generated/inputActions";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {isHighScoresOpen} from "../highScores/highScoresState";
import {SwarmPauseMenu} from "../pause/pauseComponents";
import {SwarmResetConfirm, SwarmSettingAction, SwarmSettingButton} from "./settingsComponents";
import {resetSwarmProgress} from "../../progress/progressLoading";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../../generated/resources";
import {SWARM_CONFIG_FILE} from "../../session";
import {SwarmControlsMenu} from "./controls/controlsComponents";
import {activatedByRepeat} from "./controls/controlsInput";
import {openControlsMenu} from "./controls/controlsOpening";
import {ScoreboardMirrorSystem} from "../../flow/scoreboardMirrorSystem";
import {SwarmArenaSystem} from "../../arena/arena";
import {playUiConfirmSound} from "../../audio/cueSounds";

export const SETTINGS_PREFAB_FIELD = "SwarmConfig.menu.settingsPrefab";
const RESET_CONFIRM_PREFAB_FIELD = "SwarmConfig.menu.resetConfirmPrefab";

type SwarmReset = typeof SwarmSettingAction.Reset | typeof SwarmSettingAction.ResetProgress;

function isFooterButton({action}: Readonly<SwarmSettingButton>): boolean {
    return action !== SwarmSettingAction.Adjust;
}

export class SwarmSettingsMenuSystem extends System {
    private _pauseMenus = this.createEntityQuery([SwarmPauseMenu]);
    private _controlsMenus = this.createEntityQuery([SwarmControlsMenu]);
    private readonly _menu = new GameMenu(this, SwarmSettingButton, MenuAxis.None);
    private readonly _confirm = new GameMenu(this, SwarmSettingButton, MenuAxis.Both);
    private _actions!: ProjectInputActions;
    private _pendingReset: SwarmReset = SwarmSettingAction.Reset;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmArenaSystem, ScoreboardMirrorSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [SettingRowsSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const togglesMenu = this.world.resources.get(Input).actionPressed(this._actions.openSettings);
        if (!this._menu.isOpen) {
            if (togglesMenu && this.canOpen()) this.openMenu();
        } else if (!this._menu.isSpawned || this._controlsMenus.hasEntity()) return;
        else if (this._confirm.isOpen) this.answerReset();
        else if (togglesMenu) {
            cueMenu(this.world, MenuCue.Back);
            this._menu.close();
        } else this.run();
    }

    private canOpen(): boolean {
        return !isCoopMenuOpen(this.world) && !isHighScoresOpen(this.world) && (this.world.resources.get(SwarmState).phase === SwarmPhase.Title || this._pauseMenus.hasEntity());
    }

    public openMenu(): void {
        if (this._menu.isOpen) return;
        const prefab = requirePrefab(this.world.resources.get(SwarmConfig).menu.settingsPrefab, SETTINGS_PREFAB_FIELD, SWARM_CONFIG_FILE);
        if (this._pauseMenus.hasEntity()) this._menu.openOver(prefab);
        else this._menu.open(prefab);
        playUiConfirmSound(this.world);
    }

    private run(): void {
        const action = this._menu.run(SwarmSettingAction.Close);
        switch (action) {
            case SwarmSettingAction.Close:
                this._menu.close();
                return;
            case SwarmSettingAction.Controls:
                if (!activatedByRepeat(this.world.resources.get(Input))) openControlsMenu(this.world);
                return;
            case SwarmSettingAction.Reset:
            case SwarmSettingAction.ResetProgress:
                this._pendingReset = action;
                this._confirm.open(requirePrefab(this.world.resources.get(SwarmConfig).menu.resetConfirmPrefab, RESET_CONFIRM_PREFAB_FIELD, SWARM_CONFIG_FILE), SwarmSettingAction.CancelReset);
                return;
            case undefined:
                this.stepWithPad();
                return;
        }
    }

    private stepWithPad(): void {
        const {navigateDown, navigateUp, navigateLeft, navigateRight} = this._actions, pressed = (action: typeof navigateDown): boolean => actionStepWithoutKeyDown(this.world, action);
        if (pressed(navigateDown)) this._menu.step(MenuStep.Next);
        else if (pressed(navigateUp)) this._menu.step(MenuStep.Previous);
        else if (this._menu.focusedAction() === SwarmSettingAction.Adjust) return;
        else if (pressed(navigateRight)) this._menu.step(MenuStep.Next, isFooterButton);
        else if (pressed(navigateLeft)) this._menu.step(MenuStep.Previous, isFooterButton);
    }

    private answerReset(): void {
        const {resetConfigQuestion, resetProgressQuestion} = this.world.resources.get(SwarmConfig).menu, resetsProgress = this._pendingReset === SwarmSettingAction.ResetProgress;
        const question = this.entityManager.getComponent<SwarmResetConfirm>(this._confirm.root, SwarmResetConfirm)?.question ?? NULL_ENTITY;
        writeUiText(this.world, question, resetsProgress ? resetProgressQuestion : resetConfigQuestion);
        const answer = this._confirm.run(SwarmSettingAction.CancelReset);
        if (answer === undefined) return;
        this._confirm.close();
        if (answer !== SwarmSettingAction.ConfirmReset) return;
        if (resetsProgress) resetSwarmProgress(this.world);
        else resetGameSettings(this.world);
    }
}
