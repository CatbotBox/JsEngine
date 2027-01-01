import {BeforeTranslationSystemGroup, HeldSystems, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {quitWhereOffered} from "@jsengine/engine/hostWindow";
import {Input, TouchControls} from "@jsengine/engine/input";
import {AngularMotionSystem} from "@jsengine/engine/motion";
import {ParticleSystem} from "@jsengine/engine/particles";
import {PhysicsSystemGroup} from "@jsengine/engine/physics";
import {requirePrefab} from "@jsengine/engine/scene";
import {writeUiText} from "@jsengine/engine/ui";
import {cueMenu, GameMenu, MenuAxis, MenuCue} from "@jsengine/engine/ui/gameMenu";
import {MarbleConfig, MarblePhase, MarbleState} from "../generated/resources";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {marathonRunning, restartMarathon} from "./marathon";
import {MarbleMenuAction, MarbleMenuButton} from "./menuComponents";
import {MovingPlatformSystem} from "./platform";
import {recordUnfinishedAttempt} from "./progress";
import {loadMarbleLevel, loadMarbleTitle, MARBLE_CONFIG_FILE} from "./sceneFlow";
import {MarbleTiltSystem} from "./tilt";

const PAUSE_PREFAB_FIELD = "MarbleConfig.pausePrefab";
const ABANDON_PREFAB_FIELD = "MarbleConfig.marathon.abandonConfirmPrefab";
const NO_SYSTEMS: readonly SystemCtor<System>[] = [];

function simulationSystems(): readonly SystemCtor<System>[] {
    return [PhysicsSystemGroup, AngularMotionSystem, MovingPlatformSystem, MarbleTiltSystem, ParticleSystem];
}

export class MarblePauseSystem extends System {
    private readonly _menu = new GameMenu(this, MarbleMenuButton);
    private readonly _abandon = new GameMenu(this, MarbleMenuButton, MenuAxis.Both);
    private readonly _held = new HeldSystems();
    private readonly _simulation = simulationSystems();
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
        this._held.holdOnly(this.world, state.paused ? this._simulation : NO_SYSTEMS);
    }

    private followInput(state: MarbleState, input: Input): void {
        if (this._menu.isOpen) this.runMenu(state);
        else if (state.phase === MarblePhase.Playing && input.actionPressed(this._actions.pause)) this.open(state);
        else if (state.paused) state.paused = false;
    }

    private open(state: MarbleState): void {
        this._menu.open(requirePrefab(this.world.resources.get(MarbleConfig).pausePrefab, PAUSE_PREFAB_FIELD, MARBLE_CONFIG_FILE));
        state.paused = true;
        cueMenu(this.world, MenuCue.Confirm);
    }

    private close(state: MarbleState): void {
        this._abandon.close();
        this._menu.close();
        state.paused = false;
        this.world.resources.tryGet(TouchControls)?.recalibrateTilt();
    }

    private runMenu(state: MarbleState): void {
        if (state.phase !== MarblePhase.Playing || !state.paused) {
            this.close(state);
            return;
        }
        if (this._abandon.isOpen) {
            this.answerAbandon(state);
            return;
        }
        if (marathonRunning(this.world)) writeUiText(this.world, this._menu.buttonOf(MarbleMenuAction.RestartLevel), this.world.resources.get(MarbleConfig).marathon.texts.restartLabel);
        const chosen = this._menu.run(MarbleMenuAction.Resume);
        if (chosen !== undefined) this.activate(chosen, state);
    }

    private activate(action: MarbleMenuAction, state: MarbleState): void {
        switch (action) {
            case MarbleMenuAction.Resume:
                this.close(state);
                return;
            case MarbleMenuAction.RestartLevel:
                this.close(state);
                if (marathonRunning(this.world)) restartMarathon(this.world);
                else loadMarbleLevel(this.world, state.levelIndex);
                return;
            case MarbleMenuAction.LevelSelect:
                if (marathonRunning(this.world)) {
                    this._abandon.openOver(requirePrefab(this.world.resources.get(MarbleConfig).marathon.abandonConfirmPrefab, ABANDON_PREFAB_FIELD, MARBLE_CONFIG_FILE), MarbleMenuAction.CancelAbandon);
                    return;
                }
                this.close(state);
                loadMarbleTitle(this.world);
                return;
            case MarbleMenuAction.OpenSettings:
                state.settingsOpen = true;
                return;
            case MarbleMenuAction.QuitGame:
                recordUnfinishedAttempt(this.world, state);
                quitWhereOffered(this.world);
                return;
        }
    }

    private answerAbandon(state: MarbleState): void {
        const answer = this._abandon.run(MarbleMenuAction.CancelAbandon);
        if (answer === undefined) return;
        this._abandon.close();
        if (answer !== MarbleMenuAction.ConfirmAbandon) return;
        this.close(state);
        loadMarbleTitle(this.world);
    }
}
