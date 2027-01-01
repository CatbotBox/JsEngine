import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {TouchControls, TouchControlsButton} from "@jsengine/engine/input";
import {projectInputActionNames} from "../../generated/inputActions";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/resources";
import type {HintText} from "../../generated/resources";
import {padButtonFor, reboundPadButton} from "./controls/boundActions";
import type {SwarmControls} from "./controls/boundActions";
import {swarmControlsOf} from "./controls/swarmControls";

const NO_BUTTONS: readonly TouchControlsButton[] = [];
const FIRST_CHOICE = 0;

interface ShownSticks {
    readonly left: boolean;
    readonly right: boolean;
}

interface ShownTouchControls {
    readonly phase: SwarmPhase;
    readonly paused: boolean;
}

const NO_STICKS: ShownSticks = {left: false, right: false};

interface TouchChoice {
    readonly action: string;
    readonly hint: HintText;
}

function touchButtonOf(controls: SwarmControls, choice: TouchChoice): TouchControlsButton {
    const button = padButtonFor(controls, choice.action);
    if (button === undefined) throw new Error(`The touch controls show "${choice.action}" while choosing an augment, but it binds no gamepad button: give it one in assets/input.asset.json`);
    const entry = new TouchControlsButton();
    entry.button = button;
    entry.label = choice.hint.touch;
    return entry;
}

function reboundTouchButton(controls: SwarmControls, shipped: TouchControlsButton): TouchControlsButton {
    const entry = new TouchControlsButton();
    entry.button = reboundPadButton(controls, shipped.button);
    entry.label = shipped.label;
    return entry;
}

function usesSticks(phase: SwarmPhase): boolean {
    return phase === SwarmPhase.Playing || phase === SwarmPhase.Starting;
}

export class SwarmTouchControlsSystem extends System {
    private _controls: TouchControls | undefined = undefined;
    private _shippedButtons: readonly TouchControlsButton[] = NO_BUTTONS;
    private _playButtons: readonly TouchControlsButton[] = NO_BUTTONS;
    private _boundRevision: number | undefined = undefined;
    private _choosingButtons: readonly TouchControlsButton[] = NO_BUTTONS;
    private _shown: ShownTouchControls | undefined = undefined;
    private _shippedSticks = NO_STICKS;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TouchControls);
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        const controls = this.world.resources.get(TouchControls), {phase, paused} = this.world.resources.get(SwarmState);
        if (controls !== this._controls) this.adopt(controls);
        const bound = swarmControlsOf(this.world);
        if (bound.revision !== this._boundRevision) this.bindButtons(bound);
        if (phase === this._shown?.phase && paused === this._shown.paused) return;
        this._shown = {phase, paused};
        const sticks = usesSticks(phase) && !paused ? this._shippedSticks : NO_STICKS;
        controls.leftStick = sticks.left;
        controls.rightStick = sticks.right;
        controls.buttons = this.buttonsFor(phase).filter(({button}) => !paused || button === padButtonFor(bound, projectInputActionNames.pause));
    }

    private adopt(controls: TouchControls): void {
        this._controls = controls;
        this._shippedButtons = controls.buttons;
        this._shippedSticks = {left: controls.leftStick, right: controls.rightStick};
        this._boundRevision = undefined;
    }

    private bindButtons(controls: SwarmControls): void {
        this._boundRevision = controls.revision;
        this._shown = undefined;
        this._playButtons = this._shippedButtons.map(button => reboundTouchButton(controls, button));
        const actions = projectInputActionNames, hints = this.world.resources.get(SwarmConfig).hud.hints;
        const augmentChoices: TouchChoice[] = [
            {action: actions.chooseFirstAugment, hint: hints.firstAugment},
            {action: actions.chooseSecondAugment, hint: hints.secondAugment},
            {action: actions.chooseThirdAugment, hint: hints.thirdAugment},
        ].slice(FIRST_CHOICE, this.world.resources.get(SwarmConfig).augments.choices);
        const choices = [...augmentChoices, {action: actions.reroll, hint: hints.reroll}, {action: actions.skipAugment, hint: hints.skip}, {action: actions.pause, hint: hints.pause}];
        this._choosingButtons = choices.map(choice => touchButtonOf(controls, choice));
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
