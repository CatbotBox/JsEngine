import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {AudioOneShot} from "@jsengine/engine/audio";
import {Input} from "@jsengine/engine/input";
import {requirePrefab} from "@jsengine/engine/scene";
import {UiText} from "@jsengine/engine/ui";
import {MarbleConfig, MarblePhase, MarbleState, TitlePanel} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {EFFECT_OPTIONS} from "./audioBuses";
import {CoveringPanel} from "./coveringPanel";
import {EndingFireworks} from "./endingFireworks";
import {endingLineText} from "./endingTexts";
import {startMarathon} from "./marathon";
import {EVERY_SET} from "./marathonCourses";
import {EndingText, MarbleMenuAction, MarbleMenuButton} from "./menuComponents";
import {actionSteps, backPressed, chosenMenuButton, chosenMenuEntity, enabledMenuButtonOf, MenuButtonFinder, MenuStep, navigateMenu} from "./menus";
import {MenuSound, playMenuSound} from "./menuSounds";
import {marbleProgressOf} from "./progress";
import {MarbleResultsSystem} from "./resultsPanel";
import {loadMarbleFrontPage, MARBLE_CONFIG_FILE} from "./sceneFlow";
import {MarbleTitleSystem} from "./titleMenu";

const ENDING_PREFAB_FIELD = "MarbleConfig.ending.prefab";
const NO_STEPS = 0;
const LINE_ROWS = {read: {line: EndingText}, write: {label: UiText}};

function endingShown(state: MarbleState): boolean {
    return state.phase === MarblePhase.Title ? state.titlePanel === TitlePanel.Ending : state.phase === MarblePhase.Won && state.endingOpen;
}

export class MarbleEndingSystem extends System {
    private readonly _buttons = this.createEntityQuery([MarbleMenuButton]);
    private readonly _lines = this.createEntityQuery([EndingText, UiText]);
    private readonly _finder = new MenuButtonFinder(this._buttons);
    private readonly _panel = new CoveringPanel();
    private readonly _fireworks = new EndingFireworks();
    private readonly _focusOrder: Entity[] = [];
    private _fillPending = false;
    private _focusPending = false;
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MarbleTitleSystem, MarbleResultsSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const state = this.world.resources.get(MarbleState), config = this.world.resources.get(MarbleConfig), input = this.world.resources.get(Input);
        if (!this._panel.isOpen) {
            const chosen = chosenMenuEntity(this.world, input, this._actions.menuConfirm);
            if (enabledMenuButtonOf(this.world, chosen)?.action === MarbleMenuAction.OpenEnding) this.open(state, config, chosen);
            return;
        }
        if (!endingShown(state)) {
            this.leave(state);
            return;
        }
        if (!this._panel.menu.isSpawned(this.world)) return;
        if (this._fillPending) this.fill(config);
        this._fireworks.advance(this.world, config.ending, this.world.time.deltaTimeMs);
        this.runMenu(state, input);
    }

    private open(state: MarbleState, config: MarbleConfig, chosen: Entity): void {
        this._panel.open(this.world, requirePrefab(config.ending.prefab, ENDING_PREFAB_FIELD, MARBLE_CONFIG_FILE), chosen);
        this._fillPending = true;
        this._focusPending = true;
        this._fireworks.start();
        if (state.phase === MarblePhase.Title) state.titlePanel = TitlePanel.Ending;
        else state.endingOpen = true;
        const jingle = config.sounds.newBest;
        if (jingle !== undefined) AudioOneShot.play(this.world, jingle, EFFECT_OPTIONS);
    }

    private fill(config: MarbleConfig): void {
        const progress = marbleProgressOf(this.world).data;
        this._lines.stream(LINE_ROWS).consume(({line, label}) => {
            label.text = endingLineText(config, progress, line.line);
        });
        this._fillPending = false;
    }

    private runMenu(state: MarbleState, input: Input): void {
        const actions = this._actions;
        input.claimTap();
        if (this._focusPending && this._finder.focus(this.world, MarbleMenuAction.CloseEnding)) this._focusPending = false;
        if (backPressed(input, actions)) {
            this.goBack(state);
            return;
        }
        const chosen = chosenMenuButton(this.world, input, actions.menuConfirm)?.action;
        if (chosen === MarbleMenuAction.StartMarathon) this.leaveForMarathon(state);
        else if (chosen === MarbleMenuAction.CloseEnding) this.leaveForTitle(state);
        else this.navigate(input);
    }

    private navigate(input: Input): void {
        const actions = this._actions, root = this._panel.menu.root;
        if (input.actionPressed(actions.navigateDown) || actionSteps(this.world, input, actions.navigateRight) > NO_STEPS) navigateMenu(this.world, root, MenuStep.Next, this._focusOrder);
        else if (input.actionPressed(actions.navigateUp) || actionSteps(this.world, input, actions.navigateLeft) > NO_STEPS) navigateMenu(this.world, root, MenuStep.Previous, this._focusOrder);
    }

    private goBack(state: MarbleState): void {
        playMenuSound(this.world, MenuSound.Back);
        this._panel.close(this.world);
        this.forget(state);
    }

    private leaveForTitle(state: MarbleState): void {
        if (state.phase === MarblePhase.Title) {
            this.goBack(state);
            return;
        }
        playMenuSound(this.world, MenuSound.Confirm);
        this.leave(state);
        loadMarbleFrontPage(this.world);
    }

    private leaveForMarathon(state: MarbleState): void {
        playMenuSound(this.world, MenuSound.Confirm);
        this.leave(state);
        startMarathon(this.world, EVERY_SET);
    }

    private leave(state: MarbleState): void {
        this._panel.closeLeavingCoveredHidden(this.world);
        this.forget(state);
    }

    private forget(state: MarbleState): void {
        this._fillPending = false;
        this._focusPending = false;
        state.endingOpen = false;
        if (state.titlePanel === TitlePanel.Ending) state.titlePanel = TitlePanel.None;
    }
}
