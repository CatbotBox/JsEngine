import {canJoinCoop} from "@jsengine/engine/coop";
import {CoopMenuButton, CoopMenuSystem, isCoopMenuOpen, openCoopMenu} from "@jsengine/engine/coop/menu";
import {BeforeTranslationSystemGroup, INCLUDING_DISABLED, NetworkRoles, NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor, World} from "@jsengine/engine/core";
import {quittingOffered, quitWhereOffered} from "@jsengine/engine/hostWindow";
import {Input} from "@jsengine/engine/input";
import {showUiNode, UiText} from "@jsengine/engine/ui";
import {projectInputActionsOf} from "../../../generated/inputActions";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {cueMenu, GameMenu, MenuCue} from "@jsengine/engine/ui/gameMenu";
import {TanksConfig, TanksPhase, TanksState} from "../../../generated/config";
import {runRequestsOf} from "../../flow/runTransitions";
import {TanksGameFlowSystem} from "../../flow/gameFlowSystem";
import {TanksMenuAction, TanksMenuButton} from "../menu/menuComponents";
import {backsOutThrough} from "../menu/menuBackOut";
import {HostedMode, hostsSurvival} from "../../online/teamRequests";
import {saveRunOptions} from "../../progress/progress";
import {FURTHEST_STAGE, stepTitleDifficulty, stepTitleRun, titleChoiceUnlocked, titleMenuOf} from "./titleMenu";
import {stepTitleStage, titleStageOf} from "./titleStages";
import {TanksTitle} from "./titleComponents";
import {openTanksSettings, tanksSettingsOpen} from "../settings/settingsMenu";

const HOST_BUTTON_ROWS = {read: {button: CoopMenuButton}, write: {label: UiText}};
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
    private _hostButtons = this.createEntityQuery([CoopMenuButton, UiText]);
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
            this.labelHostButton();
            return;
        }
        const input = this.world.resources.get(Input);
        if (input.actionPressed(this._actions.menuBack)) {
            if (quittingOffered(this.world) && backsOutThrough(this.world, this._menu, TanksMenuAction.QuitGame)) this.world.requestQuit();
            return;
        }
        const action = this._menu.run();
        if (this.stepsRow(input, action)) cueMenu(this.world, MenuCue.Move);
        else if (action === TanksMenuAction.Play && !titleChoiceUnlocked(this.world)) cueMenu(this.world, MenuCue.Denied);
        else if (action !== undefined) this.choose(action);
    }

    private labelHostButton(): void {
        const {hostCoopButton, hostSurvivalButton} = this.world.resources.get(TanksConfig).coop, text = hostsSurvival(this.world) ? hostSurvivalButton : hostCoopButton;
        this._hostButtons.stream(HOST_BUTTON_ROWS).consume(({button, label}) => {
            if (button.hostedMode !== HostedMode.Coop || label.text === text) return Unchanged;
            label.text = text;
            return undefined;
        });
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
