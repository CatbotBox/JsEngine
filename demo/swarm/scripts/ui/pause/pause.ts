import {hostedJoinAddressesOf} from "@jsengine/engine/coop";
import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {formatHudText, NOT_IN_TREE, UiFocus, UiInteractable, UiText, UiTreeIndex} from "@jsengine/engine/ui";
import {projectInputActionsOf} from "../../../generated/inputActions";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {SwarmPauseAction, SwarmPauseButton, SwarmPauseMenu, SwarmPauseNote} from "./pauseComponents";
import {SwarmSettingsMenu} from "../settings/settingsComponents";
import {SwarmConfig, SwarmState} from "../../../generated/config";
import {isNetworked, isPlayPhase, SWARM_CONFIG_FILE} from "../../session";
import {quitWhereOffered} from "../../flow/quitting";
import {leaveRunForTitle, SwarmRunRequests} from "../../flow/runTransitions";
import {SwarmControlSystem} from "../../flow/controlSystem";
import {SwarmSettingsMenuSystem} from "../settings/settingsMenu";
import {playUiConfirmSound} from "../../audio/cueSounds";
import {SimulationFreeze} from "./simulationFreeze";
import {clickedPauseAction, enabledPauseActionOf, movePauseFocus, NEXT_BUTTON, PREVIOUS_BUTTON} from "./pauseMenuButtons";

const PAUSE_PREFAB_FIELD = "SwarmConfig.menu.pausePrefab";
const FIRST_ADDRESS = 0;
const NO_MENU_ENTITIES: readonly Entity[] = [];
const SETTINGS_ALREADY_SHOWN = true;
const SETTINGS_REQUESTED = false;
const BUTTON_ROWS = {read: {button: SwarmPauseButton}};
const RESTART_BUTTON_ROWS = {read: {button: SwarmPauseButton}, write: {interactable: UiInteractable}};
const NOTE_ROWS = {write: {label: UiText}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class SwarmPauseMenuSystem extends System {
    private _settingsMenus = this.createEntityQuery([SwarmSettingsMenu]);
    private _buttons = this.createEntityQuery([SwarmPauseButton]);
    private _restartButtons = this.createEntityQuery([SwarmPauseButton, UiInteractable]);
    private _notes = this.createEntityQuery([SwarmPauseNote, UiText]);
    private _actions!: ProjectInputActions;
    private readonly _freeze = new SimulationFreeze();
    private readonly _buttonOrder: Entity[] = [];
    private _open = false;
    private _menuRoot: Entity = NULL_ENTITY;
    private _menuEntities: readonly Entity[] = NO_MENU_ENTITIES;
    private _focusPending: SwarmPauseAction | undefined;
    private _settingsFromPause = false;
    private _settingsSeen = false;
    private _foundButton: Entity = NULL_ENTITY;
    private _searchedAction: SwarmPauseAction = SwarmPauseAction.Resume;
    private _restartAllowed = true;
    private _note = "";

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmSettingsMenuSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [SwarmControlSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState), input = this.world.resources.get(Input);
        if (this._settingsFromPause) this.followSettings(state);
        else if (this._open) this.runMenu(state, input);
        else if (isPlayPhase(state.phase) && !this._settingsMenus.hasEntity() && input.actionPressed(this._actions.pause)) {
            this.open(state, SwarmPauseAction.Resume);
            playUiConfirmSound(this.world);
        }
        this._freeze.apply(this.world, state.paused && !isNetworked(this.world));
    }

    private runMenu(state: SwarmState, input: Input): void {
        if (!isPlayPhase(state.phase)) {
            this.resume(state);
            return;
        }
        if (this._settingsMenus.hasEntity()) {
            this.leaveForSettings(SETTINGS_ALREADY_SHOWN);
            return;
        }
        if (input.actionPressed(this._actions.pause) && !this.pressesMenuAction(input)) {
            this.resume(state);
            playUiConfirmSound(this.world);
            return;
        }
        this.refreshNote(state);
        this.refreshRestart();
        if (this._focusPending !== undefined && this.focusButton(this._focusPending)) this._focusPending = undefined;
        const clicked = clickedPauseAction(this.world);
        if (clicked !== undefined) {
            this.activate(clicked, state);
            return;
        }
        const focused = input.actionPressed(this._actions.menuConfirm) ? enabledPauseActionOf(this.world, this.world.resources.getOrCreate(UiFocus).focused) : undefined;
        if (focused !== undefined) {
            this.activate(focused, state);
            return;
        }
        if (input.actionPressed(this._actions.navigateDown)) movePauseFocus(this.world, this._menuRoot, NEXT_BUTTON, this._buttonOrder);
        else if (input.actionPressed(this._actions.navigateUp)) movePauseFocus(this.world, this._menuRoot, PREVIOUS_BUTTON, this._buttonOrder);
    }

    private pressesMenuAction(input: Input): boolean {
        const actions = this._actions;
        return input.actionPressed(actions.navigateUp) || input.actionPressed(actions.navigateDown) || input.actionPressed(actions.navigateLeft) || input.actionPressed(actions.navigateRight)
            || (input.actionPressed(actions.menuConfirm) && !input.tapped) || input.actionPressed(actions.openSettings);
    }

    private activate(action: SwarmPauseAction, state: SwarmState): void {
        playUiConfirmSound(this.world);
        switch (action) {
            case SwarmPauseAction.Resume:
                this.resume(state);
                return;
            case SwarmPauseAction.Settings:
                this.openSettings();
                return;
            case SwarmPauseAction.Restart:
                if (!this._restartAllowed) return;
                this.world.resources.getOrCreate(SwarmRunRequests).restart = true;
                this.close();
                return;
            case SwarmPauseAction.QuitToTitle:
                this.close();
                leaveRunForTitle(this.world);
                return;
            case SwarmPauseAction.QuitGame:
                quitWhereOffered(this.world);
                return;
        }
    }

    private open(state: SwarmState, focus: SwarmPauseAction): void {
        const prefab = requirePrefab(this.world.resources.get(SwarmConfig).menu.pausePrefab, PAUSE_PREFAB_FIELD, SWARM_CONFIG_FILE);
        const spawner = this.world.resources.get(PrefabSpawner);
        if (spawner.templateOf(prefab).rootComponentDefaults(SwarmPauseMenu) === undefined) {
            throw new Error(`Prefab "${prefab.sourcePath}" (${PAUSE_PREFAB_FIELD}) needs a SwarmPauseMenu on its root entity`);
        }
        const spawned = spawner.spawn(commandBufferOf(this.world), prefab);
        this._menuRoot = spawned.root;
        this._menuEntities = spawned.entities;
        this._open = true;
        this._focusPending = focus;
        state.paused = !isNetworked(this.world);
    }

    private close(): void {
        const buffer = commandBufferOf(this.world), entityManager = this.world.entityManager;
        for (const entity of this._menuEntities) {
            if (entityManager.exists(entity)) buffer.destroyEntity(entity);
        }
        this._menuEntities = NO_MENU_ENTITIES;
        this._menuRoot = NULL_ENTITY;
        this._open = false;
        this._focusPending = undefined;
    }

    private resume(state: SwarmState): void {
        this.close();
        state.paused = false;
    }

    private openSettings(): void {
        const settings = this.world.tryGetSystem(SwarmSettingsMenuSystem);
        if (settings === undefined) return;
        settings.openMenu();
        this.leaveForSettings(SETTINGS_REQUESTED);
    }

    private leaveForSettings(settingsShown: boolean): void {
        this.close();
        this._settingsFromPause = true;
        this._settingsSeen = settingsShown;
    }

    private followSettings(state: SwarmState): void {
        if (this._settingsMenus.hasEntity()) {
            this._settingsSeen = true;
            return;
        }
        if (!this._settingsSeen) return;
        this._settingsFromPause = false;
        this._settingsSeen = false;
        if (isPlayPhase(state.phase)) this.open(state, SwarmPauseAction.Settings);
        else state.paused = false;
    }

    private refreshNote(state: SwarmState): void {
        this._note = isNetworked(this.world) ? this.networkedNote() : formatHudText(this.world.resources.get(SwarmConfig).menu.pausedNoteFormat, {wave: state.wave, score: state.score});
        this._notes.stream(NOTE_ROWS).consume(({label}) => {
            if (label.text === this._note) return Unchanged;
            label.text = this._note;
            return undefined;
        });
    }

    private networkedNote(): string {
        const {coop, menu} = this.world.resources.get(SwarmConfig), address = hostedJoinAddressesOf(this.world)[FIRST_ADDRESS];
        return address === undefined ? menu.coopPauseNote : formatHudText(coop.menu.hostPauseNoteFormat, {address});
    }

    private refreshRestart(): void {
        this._restartAllowed = !isNetworked(this.world);
        this._restartButtons.stream(RESTART_BUTTON_ROWS).consume(({button, interactable}) => {
            const disabled = button.action === SwarmPauseAction.Restart && !this._restartAllowed;
            if (interactable.disabled === disabled) return Unchanged;
            interactable.disabled = disabled;
            return undefined;
        });
    }

    private buttonFor(action: SwarmPauseAction): Entity {
        this._foundButton = NULL_ENTITY;
        this._searchedAction = action;
        this._buttons.stream(BUTTON_ROWS, WITH_ENTITIES).consume(({entity, button}) => {
            if (button.action === this._searchedAction) this._foundButton = entity;
        });
        return this._foundButton;
    }

    private focusButton(action: SwarmPauseAction): boolean {
        const tree = this.world.resources.tryGet(UiTreeIndex);
        const button = this.buttonFor(action);
        if (tree === undefined || button === NULL_ENTITY || tree.indexOf(button) === NOT_IN_TREE) return false;
        this.world.resources.getOrCreate(UiFocus).focus(button);
        return true;
    }

}
