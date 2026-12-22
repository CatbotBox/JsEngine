import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {Input, TouchControls, TouchControlsButton} from "@jsengine/engine/input";
import type {InputAction} from "@jsengine/engine/input";
import {projectInputActionsOf} from "../../generated/inputActions";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/config";
import type {HintText} from "../../generated/config";

const FIRST_BINDING = 0;
const NO_BUTTONS: readonly TouchControlsButton[] = [];
const FIRST_CHOICE = 0;

interface TouchChoice {
    readonly action: InputAction;
    readonly hint: HintText;
}

function touchButtonOf(input: Input, choice: TouchChoice): TouchControlsButton {
    const action = input.actionName(choice.action), button = input.actionGamepadButtons(choice.action)[FIRST_BINDING];
    if (button === undefined) throw new Error(`The touch controls show "${action}" while choosing an augment, but it binds no gamepad button: give it one in assets/input.asset.json`);
    const entry = new TouchControlsButton();
    entry.button = button;
    entry.label = choice.hint.touch;
    return entry;
}

export class SwarmTouchControlsSystem extends System {
    private _controls: TouchControls | undefined = undefined;
    private _playButtons: TouchControlsButton[] = [];
    private _choosingButtons: TouchControlsButton[] = [];
    private _shownPhase: SwarmPhase | undefined = undefined;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TouchControls);
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        const controls = this.world.resources.get(TouchControls), phase = this.world.resources.get(SwarmState).phase;
        if (controls !== this._controls) this.adopt(controls);
        if (phase === this._shownPhase) return;
        this._shownPhase = phase;
        controls.buttons = [...this.buttonsFor(phase)];
    }

    private adopt(controls: TouchControls): void {
        this._controls = controls;
        this._playButtons = controls.buttons;
        this._shownPhase = undefined;
        const input = this.world.resources.get(Input), actions = projectInputActionsOf(this.world), hints = this.world.resources.get(SwarmConfig).hud.hints;
        const augmentChoices: TouchChoice[] = [
            {action: actions.chooseFirstAugment, hint: hints.firstAugment},
            {action: actions.chooseSecondAugment, hint: hints.secondAugment},
            {action: actions.chooseThirdAugment, hint: hints.thirdAugment},
        ].slice(FIRST_CHOICE, this.world.resources.get(SwarmConfig).augments.choices);
        const choices = [...augmentChoices, {action: actions.reroll, hint: hints.reroll}, {action: actions.skipAugment, hint: hints.skip}, {action: actions.pause, hint: hints.pause}];
        this._choosingButtons = choices.map(choice => touchButtonOf(input, choice));
    }

    private buttonsFor(phase: SwarmPhase): readonly TouchControlsButton[] {
        switch (phase) {
            case SwarmPhase.Playing:
                return this._playButtons;
            case SwarmPhase.Choosing:
                return this._choosingButtons;
            case SwarmPhase.Title:
            case SwarmPhase.Starting:
            case SwarmPhase.GameOver:
                return NO_BUTTONS;
        }
    }
}
