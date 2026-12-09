import {BeforeTranslationSystemGroup, INCLUDING_DISABLED, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {projectInputActionsOf} from "../../../generated/inputActions";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {TanksPhase, TanksState} from "../../../generated/config";
import {runRequestsOf} from "../../flow/runTransitions";
import {TanksGameFlowSystem} from "../../flow/gameFlowSystem";
import {TanksMenuAction} from "../menu/menuComponents";
import {MenuNavigator} from "../menu/menuNavigator";
import {stepTitleDifficulty, titleChoiceUnlocked, titleMenuOf} from "./titleMenu";
import {coopSessionOf} from "../coop/coopSession";
import {TanksTitle} from "./titleComponents";
import {openTanksSettings, tanksSettingsOpen} from "../settings/settingsMenu";

const NO_ENTITIES: readonly Entity[] = [];
const NEXT_DIFFICULTY = 1;
const PREVIOUS_DIFFICULTY = -1;
const SAME_DIFFICULTY = 0;

export class TanksTitleMenuSystem extends System {
    private _titles = this.createEntityQuery([TanksTitle]);
    private readonly _menu = new MenuNavigator();
    private _actions!: ProjectInputActions;
    private _recordsWereOpen = false;
    private _settingsWereOpen = false;
    private _coopWasOpen = false;
    private _panel: Entity = NULL_ENTITY;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TanksGameFlowSystem];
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
        if (menuRoot !== this._menu.root) this._menu.bind(menuRoot, NO_ENTITIES, TanksMenuAction.Play);
        if (this.world.resources.get(TanksState).phase !== TanksPhase.Title) return;
        const recordsOpen = titleMenuOf(this.world).recordsOpen, recordsClosed = this._recordsWereOpen && !recordsOpen;
        this._recordsWereOpen = recordsOpen;
        if (recordsClosed) this._menu.focus(this.world, TanksMenuAction.Records);
        if (recordsOpen) return;
        const settingsOpen = tanksSettingsOpen(this.world), settingsClosed = this._settingsWereOpen && !settingsOpen;
        this._settingsWereOpen = settingsOpen;
        if (settingsClosed) this._menu.focus(this.world, TanksMenuAction.Settings);
        if (settingsOpen) return;
        const coopOpen = coopSessionOf(this.world).menuOpen, coopClosed = this._coopWasOpen && !coopOpen;
        this._coopWasOpen = coopOpen;
        if (coopClosed) this._menu.focus(this.world, TanksMenuAction.Coop);
        if (coopOpen) return;
        const input = this.world.resources.get(Input);
        if (input.actionPressed(this._actions.menuBack)) {
            if (this._menu.focusedAction(this.world) === TanksMenuAction.QuitGame) this.world.requestQuit();
            else this._menu.focus(this.world, TanksMenuAction.QuitGame);
            return;
        }
        const action = this._menu.chosenAction(this.world, input, this._actions);
        const step = this.difficultyStepOf(input, action);
        if (step !== SAME_DIFFICULTY) stepTitleDifficulty(this.world, step);
        if (action === TanksMenuAction.Play && titleChoiceUnlocked(this.world)) runRequestsOf(this.world).start = true;
        else if (action === TanksMenuAction.Records) titleMenuOf(this.world).recordsOpen = true;
        else if (action === TanksMenuAction.Settings && this._panel !== NULL_ENTITY) openTanksSettings(this.world, this._panel);
        else if (action === TanksMenuAction.Coop) coopSessionOf(this.world).menuOpen = true;
        else if (action === TanksMenuAction.QuitGame) this.world.requestQuit();
    }

    private difficultyStepOf(input: Input, action: TanksMenuAction | undefined): number {
        if (action === TanksMenuAction.Difficulty) return NEXT_DIFFICULTY;
        if (this._menu.focusedAction(this.world) !== TanksMenuAction.Difficulty) return SAME_DIFFICULTY;
        if (input.actionPressed(this._actions.navigateLeft)) return PREVIOUS_DIFFICULTY;
        if (input.actionPressed(this._actions.navigateRight)) return NEXT_DIFFICULTY;
        return SAME_DIFFICULTY;
    }
}
