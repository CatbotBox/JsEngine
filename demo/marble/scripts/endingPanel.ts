import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {AudioOneShot} from "@jsengine/engine/audio";
import {Input} from "@jsengine/engine/input";
import {requirePrefab} from "@jsengine/engine/scene";
import {UiText} from "@jsengine/engine/ui";
import {cueMenu, GameMenu, MenuAxis, MenuCue} from "@jsengine/engine/ui/gameMenu";
import {MarbleConfig, MarblePhase, MarbleState, TitlePanel} from "../generated/config";
import {EFFECT_OPTIONS} from "./audioBuses";
import {EndingFireworks} from "./endingFireworks";
import {endingLineText} from "./endingTexts";
import {startMarathon} from "./marathon";
import {EVERY_SET} from "./marathonCourses";
import {EndingText, MarbleMenuAction, MarbleMenuButton} from "./menuComponents";
import {marbleProgressOf} from "./progress";
import {MarbleResultsSystem} from "./resultsPanel";
import {loadMarbleFrontPage, MARBLE_CONFIG_FILE} from "./sceneFlow";
import {MarbleTitleSystem} from "./titleMenu";

const ENDING_PREFAB_FIELD = "MarbleConfig.ending.prefab";
const LINE_ROWS = {read: {line: EndingText}, write: {label: UiText}};

function endingShown(state: MarbleState): boolean {
    return state.phase === MarblePhase.Title ? state.titlePanel === TitlePanel.Ending : state.phase === MarblePhase.Won && state.endingOpen;
}

export class MarbleEndingSystem extends System {
    private readonly _lines = this.createEntityQuery([EndingText, UiText]);
    private readonly _menu = new GameMenu(this.world, MarbleMenuButton, MenuAxis.Both);
    private readonly _fireworks = new EndingFireworks();
    private _fillPending = false;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MarbleTitleSystem, MarbleResultsSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
    }

    onUpdate(): void {
        const state = this.world.resources.get(MarbleState), config = this.world.resources.get(MarbleConfig);
        if (!this._menu.isOpen) {
            if (endingShown(state)) this.open(config);
            return;
        }
        if (!endingShown(state)) {
            this.leave(state);
            return;
        }
        if (!this._menu.isSpawned) return;
        if (this._fillPending) this.fill(config);
        this._fireworks.advance(this.world, config.ending, this.world.time.deltaTimeMs);
        this.runMenu(state);
    }

    private open(config: MarbleConfig): void {
        this._menu.openOver(requirePrefab(config.ending.prefab, ENDING_PREFAB_FIELD, MARBLE_CONFIG_FILE), MarbleMenuAction.CloseEnding);
        this._fillPending = true;
        this._fireworks.start();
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

    private runMenu(state: MarbleState): void {
        this.world.resources.get(Input).claimTap();
        const chosen = this._menu.run(MarbleMenuAction.ClosePanel);
        if (chosen === MarbleMenuAction.StartMarathon) this.leaveForMarathon(state);
        else if (chosen === MarbleMenuAction.CloseEnding) this.leaveForTitle(state);
        else if (chosen === MarbleMenuAction.ClosePanel) this.goBack(state);
    }

    private goBack(state: MarbleState): void {
        this._menu.close();
        this.forget(state);
    }

    private leaveForTitle(state: MarbleState): void {
        if (state.phase === MarblePhase.Title) {
            cueMenu(this.world, MenuCue.Back);
            this.goBack(state);
            return;
        }
        cueMenu(this.world, MenuCue.Confirm);
        this.leave(state);
        loadMarbleFrontPage(this.world);
    }

    private leaveForMarathon(state: MarbleState): void {
        this.leave(state);
        startMarathon(this.world, EVERY_SET);
    }

    private leave(state: MarbleState): void {
        this._menu.leave();
        this.forget(state);
    }

    private forget(state: MarbleState): void {
        this._fillPending = false;
        state.endingOpen = false;
        if (state.titlePanel === TitlePanel.Ending) state.titlePanel = TitlePanel.None;
    }
}
