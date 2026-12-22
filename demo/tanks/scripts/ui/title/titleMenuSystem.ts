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
import {MenuSound, playChoiceSound, playMenuSound} from "../menu/menuSounds";
import {stepTitleDifficulty, stepTitleRun, titleChoiceUnlocked, titleMenuOf} from "./titleMenu";
import {coopSessionOf} from "../coop/coopSession";
import {TanksTitle} from "./titleComponents";
import {openTanksSettings, tanksSettingsOpen} from "../settings/settingsMenu";

const NO_ENTITIES: readonly Entity[] = [];
const NEXT_CHOICE = 1;
const PREVIOUS_CHOICE = -1;
const SAME_CHOICE = 0;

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
            if (this._menu.backsOutFrom(this.world, TanksMenuAction.QuitGame)) this.world.requestQuit();
            return;
        }
        const action = this._menu.chosenAction(this.world, input, this._actions);
        const step = this.rowStepOf(input, action, TanksMenuAction.Difficulty), runStep = this.rowStepOf(input, action, TanksMenuAction.Mode);
        if (step !== SAME_CHOICE) stepTitleDifficulty(this.world, step);
        if (runStep !== SAME_CHOICE) stepTitleRun(this.world, runStep);
        if (step !== SAME_CHOICE || runStep !== SAME_CHOICE) playMenuSound(this.world, MenuSound.Move);
        else if (action === TanksMenuAction.Play && !titleChoiceUnlocked(this.world)) playMenuSound(this.world, MenuSound.Denied);
        else if (action !== undefined) this.choose(action);
    }

    private choose(action: TanksMenuAction): void {
        playChoiceSound(this.world, action);
        if (action === TanksMenuAction.Play) runRequestsOf(this.world).start = true;
        else if (action === TanksMenuAction.Records) titleMenuOf(this.world).recordsOpen = true;
        else if (action === TanksMenuAction.Settings && this._panel !== NULL_ENTITY) openTanksSettings(this.world, this._panel);
        else if (action === TanksMenuAction.Coop) coopSessionOf(this.world).menuOpen = true;
        else if (action === TanksMenuAction.QuitGame) this.world.requestQuit();
    }

    private rowStepOf(input: Input, action: TanksMenuAction | undefined, row: TanksMenuAction): number {
        if (action === row) return NEXT_CHOICE;
        if (this._menu.focusedAction(this.world) !== row) return SAME_CHOICE;
        if (input.actionPressed(this._actions.navigateLeft)) return PREVIOUS_CHOICE;
        if (input.actionPressed(this._actions.navigateRight)) return NEXT_CHOICE;
        return SAME_CHOICE;
    }
}
