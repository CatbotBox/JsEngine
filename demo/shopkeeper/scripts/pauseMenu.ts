import {commandBufferOf, ENTITIES_INCLUDING_DISABLED, NULL_ENTITY, Unchanged} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {steppedNumber, UiEvents, UiFocus, UiSlider, UiText} from "@jsengine/engine/ui";
import type {UiChangeEvent} from "@jsengine/engine/ui";
import {ShopDaySummary, ShopMenuAction, ShopPauseMenu, ShopTipsChoice, ShopUi, ShopVolume, ShopVolumeSlider} from "./components";
import {shopCoachingOf, toggleCoaching} from "./coaching";
import {CONFIG_FILE} from "./configFile";
import {clickedMenuAction, enabledMenuActionOf, focusedMenuAction, focusFirstMenuButton, moveMenuFocus} from "./menuButtons";
import {menuStepOf, NO_MENU_STEP} from "./menuInput";
import {shopRunRequestsOf} from "./runRequests";
import {ShopActionSystem} from "./shopActionSystem";
import {ShopSystem} from "./shopSystem";
import {SimulationFreeze} from "./simulationFreeze";
import {showUiText} from "./uiWrites";
import {setVolume, volumeOf} from "./volumes";
import {ShopConfig, ShopPhase, ShopState} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const PAUSE_PREFAB_FIELD = "ShopConfig.pauseMenuPrefab";
const PAUSABLE_PHASES: readonly ShopPhase[] = [ShopPhase.Waiting, ShopPhase.Arriving, ShopPhase.Haggling, ShopPhase.Leaving];
const NO_MENU_ENTITIES: readonly Entity[] = [];
const NO_CHANGES: readonly UiChangeEvent[] = [];
const TIPS_CHOICE = {choice: ShopTipsChoice};
const PERCENT = 100;
const TIPS_ON_LABEL = "Shop tips: on";
const TIPS_OFF_LABEL = "Shop tips: off";
const VOLUME_ROWS = {read: {row: ShopVolumeSlider}, write: {slider: UiSlider, label: UiText}};
const SLIDERS = {read: {row: ShopVolumeSlider, slider: UiSlider}};

function volumeOfAction(action: ShopMenuAction | undefined): ShopVolume | undefined {
    if (action === ShopMenuAction.MusicVolume) return ShopVolume.Music;
    return action === ShopMenuAction.SoundVolume ? ShopVolume.Sound : undefined;
}

export class ShopPauseSystem extends ShopSystem {
    private readonly _shopUis = this.createEntityQuery([ShopUi]);
    private readonly _summaries = this.createEntityQuery([ShopDaySummary]);
    private readonly _volumeRows = this.createEntityQuery([ShopVolumeSlider, UiSlider, UiText]);
    private readonly _tipsChoices = this.createEntityQuery([ShopTipsChoice, UiText]);
    private readonly _freeze = new SimulationFreeze();
    private readonly _buttonOrder: Entity[] = [];
    private _actions!: ProjectInputActions;
    private _menuRoot: Entity = NULL_ENTITY;
    private _menuEntities: readonly Entity[] = NO_MENU_ENTITIES;
    private _focusPending = false;
    private _resumePending = false;

    override updateBefore(): readonly SystemCtor<System>[] {
        return [...super.updateBefore(), ShopActionSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireResourceForUpdate(ShopState);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const state = this.world.resources.get(ShopState), input = this.world.resources.get(Input);
        if (this._resumePending) {
            this._resumePending = false;
            state.paused = false;
        }
        if (this._menuRoot !== NULL_ENTITY) this.runMenu(state, input);
        else if (this.pausable(state) && (input.actionPressed(this._actions.pause) || clickedMenuAction(this.world) === ShopMenuAction.Pause)) this.open(state);
        this._freeze.apply(this.world, state.paused);
    }

    private pausable(state: ShopState): boolean {
        return this._shopUis.hasEntity() && !this._summaries.hasEntity() && PAUSABLE_PHASES.includes(state.phase);
    }

    private open(state: ShopState): void {
        const prefab = requirePrefab(this.world.resources.get(ShopConfig).pauseMenuPrefab, PAUSE_PREFAB_FIELD, CONFIG_FILE);
        const spawner = this.world.resources.get(PrefabSpawner);
        if (spawner.templateOf(prefab).rootComponentDefaults(ShopPauseMenu) === undefined) {
            throw new Error(`Prefab "${prefab.sourcePath}" (${PAUSE_PREFAB_FIELD}) needs a ShopPauseMenu on its root entity`);
        }
        const spawned = spawner.spawn(commandBufferOf(this.world), prefab);
        this._menuRoot = spawned.root;
        this._menuEntities = spawned.entities;
        this._focusPending = true;
        state.paused = true;
    }

    private close(): void {
        const buffer = commandBufferOf(this.world), entityManager = this.entityManager;
        for (const entity of this._menuEntities) {
            if (entityManager.exists(entity)) buffer.destroyEntity(entity);
        }
        this._menuEntities = NO_MENU_ENTITIES;
        this._menuRoot = NULL_ENTITY;
        this._focusPending = false;
        this._resumePending = true;
    }

    private runMenu(state: ShopState, input: Input): void {
        const requests = shopRunRequestsOf(this.world);
        if (requests.howToPlayOpen) return;
        const actions = this._actions;
        if (!this.pausable(state) || input.actionPressed(actions.pause) || input.actionPressed(actions.back)) {
            this.close();
            return;
        }
        if (this._focusPending && focusFirstMenuButton(this.world, this._menuRoot, this._buttonOrder)) this._focusPending = false;
        this.applySliderChanges();
        const action = clickedMenuAction(this.world) ?? (input.actionPressed(actions.confirm) ? focusedMenuAction(this.world) : undefined);
        if (action === ShopMenuAction.Resume) {
            this.close();
            return;
        }
        if (action === ShopMenuAction.BackToTitle) {
            this.close();
            requests.returnToTitle = true;
            return;
        }
        if (action === ShopMenuAction.HowToPlay) {
            requests.howToPlayOpen = true;
            return;
        }
        if (action === ShopMenuAction.ToggleTips) toggleCoaching(this.world);
        const steps = menuStepOf(this.world, actions.navigateUp, actions.navigateDown);
        if (steps !== NO_MENU_STEP) moveMenuFocus(this.world, this._menuRoot, steps, this._buttonOrder);
        this.stepFocusedVolume(menuStepOf(this.world, actions.navigateLeft, actions.navigateRight));
        this.showVolumes();
        this.showTipsChoice();
    }

    private showTipsChoice(): void {
        const choice = this._tipsChoices.tryGetSingleton(TIPS_CHOICE, ENTITIES_INCLUDING_DISABLED)?.entity;
        if (choice !== undefined) showUiText(this.world, choice, shopCoachingOf(this.world).on ? TIPS_ON_LABEL : TIPS_OFF_LABEL);
    }

    private applySliderChanges(): void {
        const changes = this.world.resources.tryGet(UiEvents)?.of("change") ?? NO_CHANGES, entityManager = this.entityManager;
        for (let i = 0; i < changes.length; i++) {
            const target = changes[i].target;
            const row = entityManager.getComponent<ShopVolumeSlider>(target, ShopVolumeSlider), slider = entityManager.getComponent<UiSlider>(target, UiSlider);
            if (row !== undefined && slider !== undefined) setVolume(this.world, row.volume, slider.value);
        }
    }

    private stepFocusedVolume(steps: number): void {
        const volume = volumeOfAction(enabledMenuActionOf(this.world, this.world.resources.getOrCreate(UiFocus).focused));
        if (volume === undefined || steps === NO_MENU_STEP) return;
        this._volumeRows.stream(SLIDERS).consume(({row, slider}) => {
            if (row.volume === volume) setVolume(this.world, volume, steppedNumber(volumeOf(this.world, volume), steps, slider));
        });
    }

    private showVolumes(): void {
        this._volumeRows.stream(VOLUME_ROWS).consume(({row, slider, label}) => {
            const value = volumeOf(this.world, row.volume), text = `${Math.round(value * PERCENT)}%`;
            if (slider.value === value && label.text === text) return Unchanged;
            slider.value = value;
            label.text = text;
            return undefined;
        });
    }
}
