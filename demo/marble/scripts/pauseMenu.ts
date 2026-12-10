import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {AngularMotionSystem} from "@jsengine/engine/motion";
import {requirePrefab} from "@jsengine/engine/scene";
import {MarbleConfig, MarblePhase, MarbleState} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {MarbleMenuAction, MarbleMenuButton} from "./menuComponents";
import {chosenMenuButton, MenuButtonFinder, MenuStep, navigateMenu, SpawnedMenu} from "./menus";
import {MenuSound, playMenuSound} from "./menuSounds";
import {MovingPlatformSystem} from "./platform";
import {recordUnfinishedAttempt} from "./progress";
import {loadMarbleLevel, loadMarbleTitle, MARBLE_CONFIG_FILE} from "./sceneFlow";
import {Simulation, SimulationFreeze} from "./simulationFreeze";
import {MarbleTiltSystem} from "./tilt";

const PAUSE_PREFAB_FIELD = "MarbleConfig.pausePrefab";

export class MarblePauseSystem extends System {
    private readonly _buttons = this.createEntityQuery([MarbleMenuButton]);
    private readonly _finder = new MenuButtonFinder(this._buttons);
    private readonly _menu = new SpawnedMenu();
    private readonly _freeze = new SimulationFreeze();
    private readonly _focusOrder: Entity[] = [];
    private _focusPending = false;
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [MarbleTiltSystem, MovingPlatformSystem, AngularMotionSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const state = this.world.resources.get(MarbleState), input = this.world.resources.get(Input);
        if (!state.settingsOpen) this.followInput(state, input);
        this._freeze.apply(this.world, state.paused ? Simulation.Frozen : Simulation.Running);
    }

    private followInput(state: MarbleState, input: Input): void {
        if (this._menu.isOpen) this.runMenu(state, input);
        else if (state.phase === MarblePhase.Playing && input.actionPressed(this._actions.pause)) this.open(state);
        else if (state.paused) state.paused = false;
    }

    private open(state: MarbleState): void {
        const prefab = requirePrefab(this.world.resources.get(MarbleConfig).pausePrefab, PAUSE_PREFAB_FIELD, MARBLE_CONFIG_FILE);
        this._menu.open(this.world, prefab);
        this._focusPending = true;
        state.paused = true;
        playMenuSound(this.world, MenuSound.Confirm);
    }

    private close(state: MarbleState): void {
        this._menu.close(this.world);
        this._focusPending = false;
        state.paused = false;
    }

    private resume(state: MarbleState): void {
        playMenuSound(this.world, MenuSound.Back);
        this.close(state);
    }

    private runMenu(state: MarbleState, input: Input): void {
        const actions = this._actions;
        if (state.phase !== MarblePhase.Playing || !state.paused) {
            this.close(state);
            return;
        }
        if (input.actionPressed(actions.pause) || input.actionPressed(actions.menuBack)) {
            this.resume(state);
            return;
        }
        if (!this._menu.settle(this.world)) return;
        if (this._focusPending && this._finder.focus(this.world, MarbleMenuAction.Resume)) this._focusPending = false;
        const chosen = chosenMenuButton(this.world, input, actions.menuConfirm);
        if (chosen !== undefined) this.activate(chosen.action, state);
        else if (input.actionPressed(actions.navigateDown)) navigateMenu(this.world, this._menu.root, MenuStep.Next, this._focusOrder);
        else if (input.actionPressed(actions.navigateUp)) navigateMenu(this.world, this._menu.root, MenuStep.Previous, this._focusOrder);
    }

    private activate(action: MarbleMenuAction, state: MarbleState): void {
        switch (action) {
            case MarbleMenuAction.Resume:
                this.resume(state);
                return;
            case MarbleMenuAction.RestartLevel:
                playMenuSound(this.world, MenuSound.Confirm);
                this.close(state);
                loadMarbleLevel(this.world, state.levelIndex);
                return;
            case MarbleMenuAction.LevelSelect:
                playMenuSound(this.world, MenuSound.Confirm);
                this.close(state);
                loadMarbleTitle(this.world);
                return;
            case MarbleMenuAction.QuitGame:
                playMenuSound(this.world, MenuSound.Confirm);
                recordUnfinishedAttempt(this.world, state);
                this.world.requestQuit();
                return;
        }
    }
}
