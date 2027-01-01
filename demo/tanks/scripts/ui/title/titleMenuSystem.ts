import {canJoinCoop, isQuickPlayOffered} from "@jsengine/engine/coop";
import {CoopMenuAction, CoopMenuButton, CoopMenuSystem, isCoopMenuOpen, openCoopMenu} from "@jsengine/engine/coop/menu";
import {BeforeTranslationSystemGroup, ENTITIES_INCLUDING_DISABLED, INCLUDING_DISABLED, NetworkRoles, NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor, World} from "@jsengine/engine/core";
import {quittingOffered, quitWhereOffered} from "@jsengine/engine/hostWindow";
import {Input} from "@jsengine/engine/input";
import {showUiNode, UiText} from "@jsengine/engine/ui";
import {projectInputActionsOf} from "../../../generated/inputActions";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {cueMenu, GameMenu, MenuCue} from "@jsengine/engine/ui/gameMenu";
import {TanksConfig, TanksPhase, TanksState} from "../../../generated/resources";
import {runRequestsOf} from "../../flow/runTransitions";
import {TanksGameFlowSystem} from "../../flow/gameFlowSystem";
import {TanksMenuAction, TanksMenuButton, TanksQuickPlayRow, TanksRunLabel} from "../menu/menuComponents";
import {choosesSurvival, HostedMode} from "../../online/teamRequests";
import {saveRunOptions} from "../../progress/progress";
import {FURTHEST_STAGE, stepTitleDifficulty, stepTitleRun, titleChoiceUnlocked, titleMenuOf} from "./titleMenu";
import {stepTitleStage, titleStageOf} from "./titleStages";
import {TanksTitle} from "./titleComponents";
import {openTanksSettings, tanksSettingsOpen} from "../settings/settingsMenu";

const RUN_LABEL_ROWS = {read: {button: CoopMenuButton}, write: {label: UiText}};
const COOP_BUTTON_ROWS = {write: {button: CoopMenuButton}};
const QUICK_PLAY_ROWS = {read: {row: TanksQuickPlayRow}};
const NEXT_CHOICE = 1;
const PREVIOUS_CHOICE = -1;
const SAME_CHOICE = 0;

interface SteppedRow {
    readonly action: TanksMenuAction;
    readonly step: (world: World, step: number) => void;
}

const STEPPED_ROWS: readonly SteppedRow[] = [
    {action: TanksMenuAction.Mode, step: stepTitleRun},
    {action: TanksMenuAction.Difficulty, step: stepTitleDifficulty},
    {action: TanksMenuAction.Stage, step: stepTitleStage},
];

export class TanksTitleMenuSystem extends System {
    private _titles = this.createEntityQuery([TanksTitle]);
    private _runLabels = this.createEntityQuery([TanksRunLabel, CoopMenuButton, UiText]);
    private _quickPlayRows = this.createEntityQuery([TanksQuickPlayRow]);
    private _coopButtons = this.createEntityQuery([CoopMenuButton]);
    private readonly _menu = new GameMenu(this, TanksMenuButton);
    private _actions!: ProjectInputActions;
    private _coopWasOpen = false;
    private _panel: Entity = NULL_ENTITY;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TanksGameFlowSystem, CoopMenuSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksState);
        this.requireAnyForUpdate(this._titles);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const title = this._titles.tryGetSingleton({title: TanksTitle}, INCLUDING_DISABLED)?.title;
        const menuRoot = title?.menu ?? NULL_ENTITY;
        this._panel = title?.panel ?? NULL_ENTITY;
        if (menuRoot !== this._menu.root) {
            this._menu.adopt(menuRoot);
            this._menu.focus(TanksMenuAction.Play);
            titleMenuOf(this.world).stage = FURTHEST_STAGE;
        }
        if (this.world.resources.get(TanksState).phase !== TanksPhase.Title) return;
        if (titleMenuOf(this.world).recordsOpen || tanksSettingsOpen(this.world)) return;
        const coopOpen = isCoopMenuOpen(this.world), coopClosed = this._coopWasOpen && !coopOpen;
        this._coopWasOpen = coopOpen;
        showUiNode(this.world, this._panel, !coopOpen);
        if (coopClosed) this._menu.focus(TanksMenuAction.Coop);
        this._menu.disable(TanksMenuAction.Coop, !canJoinCoop(this.world));
        if (coopOpen) {
            this.showChosenRun();
            this.showQuickPlayRow();
            return;
        }
        const input = this.world.resources.get(Input);
        if (input.actionPressed(this._actions.menuBack)) {
            if (quittingOffered(this.world) && this._menu.backsOutThrough(TanksMenuAction.QuitGame)) this.world.requestQuit();
            return;
        }
        const action = this._menu.run();
        if (this.stepsRow(input, action)) cueMenu(this.world, MenuCue.Move);
        else if (action === TanksMenuAction.Play && !titleChoiceUnlocked(this.world)) cueMenu(this.world, MenuCue.Denied);
        else if (action !== undefined) this.choose(action);
    }

    private showChosenRun(): void {
        const {hostCoopButton, hostSurvivalButton, quickCoopButton, quickSurvivalButton} = this.world.resources.get(TanksConfig).coop, survival = choosesSurvival(this.world);
        const hostText = survival ? hostSurvivalButton : hostCoopButton, quickText = survival ? quickSurvivalButton : quickCoopButton, mode = survival ? HostedMode.Survival : HostedMode.Coop;
        this._runLabels.stream(RUN_LABEL_ROWS, INCLUDING_DISABLED).consume(({button, label}) => {
            const text = button.action === CoopMenuAction.QuickPlay ? quickText : hostText;
            if (label.text === text) return Unchanged;
            label.text = text;
            return undefined;
        });
        this._coopButtons.stream(COOP_BUTTON_ROWS, INCLUDING_DISABLED).consume(({button}) => {
            if (button.action !== CoopMenuAction.QuickPlay || button.hostedMode === HostedMode.Versus || button.hostedMode === mode) return Unchanged;
            button.hostedMode = mode;
            return undefined;
        });
    }

    private showQuickPlayRow(): void {
        const offered = isQuickPlayOffered(this.world);
        this._quickPlayRows.stream(QUICK_PLAY_ROWS, ENTITIES_INCLUDING_DISABLED).consume(({entity}) => showUiNode(this.world, entity, offered));
    }

    private choose(action: TanksMenuAction): void {
        if (action === TanksMenuAction.Play) this.play();
        else if (action === TanksMenuAction.Records) titleMenuOf(this.world).recordsOpen = true;
        else if (action === TanksMenuAction.Settings) openTanksSettings(this.world);
        else if (action === TanksMenuAction.Coop) openCoopMenu(this.world);
        else if (action === TanksMenuAction.QuitGame) quitWhereOffered(this.world);
    }

    private play(): void {
        saveRunOptions(this.world);
        const requests = runRequestsOf(this.world);
        requests.start = true;
        requests.startStage = titleStageOf(this.world);
        cueMenu(this.world, MenuCue.Confirm);
    }

    private stepsRow(input: Input, action: TanksMenuAction | undefined): boolean {
        for (const row of STEPPED_ROWS) {
            const step = this.rowStepOf(input, action, row.action);
            if (step === SAME_CHOICE) continue;
            row.step(this.world, step);
            return true;
        }
        return false;
    }

    private rowStepOf(input: Input, action: TanksMenuAction | undefined, row: TanksMenuAction): number {
        if (action === row) return NEXT_CHOICE;
        if (this._menu.focusedAction() !== row) return SAME_CHOICE;
        if (input.actionPressed(this._actions.navigateLeft)) return PREVIOUS_CHOICE;
        if (input.actionPressed(this._actions.navigateRight)) return NEXT_CHOICE;
        return SAME_CHOICE;
    }
}
