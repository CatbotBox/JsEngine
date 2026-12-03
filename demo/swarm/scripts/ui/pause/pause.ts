import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {SpriteAnimationSystem} from "@jsengine/engine/animation";
import {Input, PointerButton} from "@jsengine/engine/input";
import {NetworkClient, PredictedSimulationGroup} from "@jsengine/engine/network";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {Children, Parent} from "@jsengine/engine/translation";
import {NOT_IN_TREE, UiEvents, UiFocus, UiInteractable, UiText, UiTreeIndex} from "@jsengine/engine/ui";
import type {UiClickEvent} from "@jsengine/engine/ui";
import {projectInputActionsOf} from "../../../generated/inputActions";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {SwarmPauseAction, SwarmPauseButton, SwarmPauseMenu, SwarmPauseNote, SwarmSettingsMenu} from "../../components";
import {SwarmConfig, SwarmState} from "../../../generated/config";
import {isConnectedClient, isNetworked, isPlayPhase, SWARM_CONFIG_FILE} from "../../session";
import {loadSceneLoggingFailures, reloadSwarmState, SwarmControlSystem, SwarmRunRequests, TITLE_SCENE_FILE} from "../../flow/gameFlow";
import {SwarmSettingsMenuSystem} from "../settings/settingsMenu";
import {AugmentPickSystem} from "../../augments/augments";
import {BossBoundsSystem, BossPhaseSystem} from "../../bosses/bosses";
import {BossLookSystem, ExplosionChainSystem} from "../../bosses/bossEffects";
import {HomingSystem, RicochetSystem} from "../../combat/bulletBehaviours";
import {BombSystem, BulletHitSystem, ShipContactSystem, SparkFadeSystem} from "../../combat/combat";
import {DasherLookSystem, DasherSystem, ScatterSystem, SpitterSystem, WeaverSystem} from "../../enemies/enemies";
import {GameFeelSystem, HitFlashSystem, ScorePopupSystem} from "../../fx/feel";
import {HiveQueenSystem} from "../../bosses/hiveQueen";
import {JuggernautSystem} from "../../bosses/juggernaut";
import {SwarmLifetimeSystem, SwarmMotionSystem} from "../../flow/motion";
import {TwinLancerSystem} from "../../bosses/twinLancers";
import {EnemySeekSystem, WaveSystem} from "../../waves/waves";
import {playUiConfirmSound, playUiNavigateSound} from "../../audio/sounds";

const PAUSE_PREFAB_FIELD = "SwarmConfig.menu.pausePrefab";
const NO_CLICKS: readonly UiClickEvent[] = [];
const NO_MENU_ENTITIES: readonly Entity[] = [];
const NEXT_BUTTON = 1;
const PREVIOUS_BUTTON = -1;
const NOT_FOUND = -1;
const FIRST_BUTTON = 0;
const FIRST_CHILD_RANK = 0;
const NEXT_CHILD_RANK = 1;
const SETTINGS_ALREADY_SHOWN = true;
const SETTINGS_REQUESTED = false;
const BUTTON_ROWS = {read: {button: SwarmPauseButton}};
const RESTART_BUTTON_ROWS = {read: {button: SwarmPauseButton}, write: {interactable: UiInteractable}};
const NOTE_ROWS = {write: {label: UiText}};
const WITH_ENTITIES = {includeEntity: true} as const;

function frozenSystems(): readonly SystemCtor<System>[] {
    return [
        WaveSystem, EnemySeekSystem, DasherSystem, DasherLookSystem, WeaverSystem, SpitterSystem, ScatterSystem,
        HiveQueenSystem, JuggernautSystem, TwinLancerSystem, BossPhaseSystem, BossBoundsSystem, BossLookSystem, ExplosionChainSystem,
        SwarmMotionSystem, SwarmLifetimeSystem, SparkFadeSystem, RicochetSystem, HomingSystem, BulletHitSystem, BombSystem, ShipContactSystem,
        GameFeelSystem, HitFlashSystem, ScorePopupSystem, AugmentPickSystem, PredictedSimulationGroup, SpriteAnimationSystem,
    ];
}

export class SwarmPauseMenuSystem extends System {
    private _settingsMenus = this.createEntityQuery([SwarmSettingsMenu]);
    private _buttons = this.createEntityQuery([SwarmPauseButton]);
    private _restartButtons = this.createEntityQuery([SwarmPauseButton, UiInteractable]);
    private _notes = this.createEntityQuery([SwarmPauseNote, UiText]);
    private _actions!: ProjectInputActions;
    private readonly _heldSystems = new Map<System, boolean>();
    private readonly _buttonOrder: Entity[] = [];
    private _frozen = false;
    private _open = false;
    private _childOrderPending = false;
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
        this.freeze(state.paused && !isNetworked(this.world));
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
        if (input.actionPressed(this._actions.pause)) {
            this.resume(state);
            playUiConfirmSound(this.world);
            return;
        }
        if (this._childOrderPending && this.orderMenuChildren()) this._childOrderPending = false;
        this.refreshNote();
        this.refreshRestart();
        if (this._focusPending !== undefined && this.focusButton(this._focusPending)) this._focusPending = undefined;
        const clicked = this.clickedAction();
        if (clicked !== undefined) {
            this.activate(clicked, state);
            return;
        }
        const focused = input.actionPressed(this._actions.menuConfirm) ? this.enabledActionOf(this.world.resources.getOrCreate(UiFocus).focused) : undefined;
        if (focused !== undefined) {
            this.activate(focused, state);
            return;
        }
        if (input.actionPressed(this._actions.navigateDown)) this.moveFocus(NEXT_BUTTON);
        else if (input.actionPressed(this._actions.navigateUp)) this.moveFocus(PREVIOUS_BUTTON);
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
                this.quitToTitle(state);
                return;
            case SwarmPauseAction.QuitGame:
                this.world.requestQuit();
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
        this._childOrderPending = true;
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
        this._childOrderPending = false;
        this._focusPending = undefined;
    }

    private orderMenuChildren(): boolean {
        const entityManager = this.world.entityManager, ranks = new Map<Entity, number>();
        for (const entity of this._menuEntities) {
            if (!entityManager.exists(entity)) return false;
            const parent = entityManager.getComponent<Parent>(entity, Parent)?.entity;
            if (parent === undefined) continue;
            const children = entityManager.getComponent<Children>(parent, Children);
            if (children === undefined) return false;
            const rank = ranks.get(parent) ?? FIRST_CHILD_RANK;
            if (children.indexOf(entity) !== rank) children.insertChild(entity, rank);
            ranks.set(parent, rank + NEXT_CHILD_RANK);
        }
        return true;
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

    private quitToTitle(state: SwarmState): void {
        this.close();
        if (!isConnectedClient(this.world)) {
            this.world.resources.getOrCreate(SwarmRunRequests).returnToTitle = true;
            return;
        }
        this.world.resources.get(NetworkClient).disconnect();
        reloadSwarmState(this.world, state);
        void loadSceneLoggingFailures(this.world, TITLE_SCENE_FILE);
    }

    private freeze(frozen: boolean): void {
        if (frozen === this._frozen) return;
        this._frozen = frozen;
        if (!frozen) {
            for (const [system, enabled] of this._heldSystems) system.enabled = enabled;
            this._heldSystems.clear();
            return;
        }
        for (const ctor of frozenSystems()) {
            const system = this.world.tryGetSystem(ctor);
            if (system === undefined || this._heldSystems.has(system)) continue;
            this._heldSystems.set(system, system.enabled);
            system.enabled = false;
        }
    }

    private refreshNote(): void {
        const menu = this.world.resources.get(SwarmConfig).menu;
        this._note = isNetworked(this.world) ? menu.coopPauseNote : menu.pausedNote;
        this._notes.stream(NOTE_ROWS).consume(({label}) => {
            if (label.text === this._note) return Unchanged;
            label.text = this._note;
            return undefined;
        });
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

    private moveFocus(direction: number): void {
        const tree = this.world.resources.tryGet(UiTreeIndex);
        const menuNode = tree?.indexOf(this._menuRoot) ?? NOT_IN_TREE;
        if (tree === undefined || menuNode === NOT_IN_TREE) return;
        const order = this._buttonOrder;
        order.length = 0;
        for (let node = menuNode; node < tree.subtreeEnd[menuNode]; node++) {
            if (this.enabledActionOf(tree.entities[node]) !== undefined) order.push(tree.entities[node]);
        }
        if (order.length === 0) return;
        const focus = this.world.resources.getOrCreate(UiFocus);
        const current = order.indexOf(focus.focused);
        const next = current === NOT_FOUND ? (direction === NEXT_BUTTON ? FIRST_BUTTON : order.length - 1) : (current + direction + order.length) % order.length;
        focus.focus(order[next]);
        playUiNavigateSound(this.world);
    }

    private clickedAction(): SwarmPauseAction | undefined {
        const clicks = this.world.resources.tryGet(UiEvents)?.of("click") ?? NO_CLICKS;
        for (let i = 0; i < clicks.length; i++) {
            if (clicks[i].button !== PointerButton.Left) continue;
            const action = this.enabledActionOf(clicks[i].target);
            if (action !== undefined) return action;
        }
        return undefined;
    }

    private enabledActionOf(entity: Entity): SwarmPauseAction | undefined {
        const entityManager = this.world.entityManager;
        if (entity === NULL_ENTITY || !entityManager.exists(entity)) return undefined;
        const button = entityManager.getComponent<SwarmPauseButton>(entity, SwarmPauseButton);
        if (button === undefined) return undefined;
        return entityManager.getComponent<UiInteractable>(entity, UiInteractable)?.disabled === true ? undefined : button.action;
    }
}
