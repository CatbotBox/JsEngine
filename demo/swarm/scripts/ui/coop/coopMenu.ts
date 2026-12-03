import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {NetworkClient} from "@jsengine/engine/network";
import {PrefabSpawner, requirePrefab, SceneLoader} from "@jsengine/engine/scene";
import {projectInputActionsOf} from "../../../generated/inputActions";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../../generated/config";
import {SWARM_CONFIG_FILE} from "../../session";
import {TITLE_SCENE_FILE} from "../../flow/runTransitions";
import {SwarmControlSystem} from "../../flow/controlSystem";
import {playUiConfirmSound} from "../../audio/cueSounds";
import {hintValuesFor} from "../../input/controlHints";
import {lastInputDeviceOf} from "../../input/inputDevice";
import {SwarmSettingsMenu} from "../settings/settingsComponents";
import {SwarmSettingsMenuSystem} from "../settings/settingsMenu";
import {TitleSelectSystem} from "../title/titleSelect";
import {orderMenuChildren} from "../pause/pauseMenuButtons";
import {SwarmCoopAction, SwarmCoopButton, SwarmCoopMenu, SwarmCoopView} from "./coopComponents";
import {coopSessionOf, SwarmCoopStage} from "./coopSession";
import type {SwarmCoopSession} from "./coopSession";
import {SwarmCoopSessionSystem} from "./coopSessionSystem";
import {CoopMenuParts} from "./coopMenuParts";
import {CoopAddressInput} from "./coopAddressInput";
import {coopViewOf, CoopMenuTexts} from "./coopMenuViews";
import {clickedCoopAction, focusedWhenShown, showTitleCoopButtons} from "./coopMenuEvents";
import {CoopMenuInput} from "./coopMenuInput";

const MENU_PREFAB_FIELD = "SwarmConfig.coop.menu.prefab";
const NO_MENU_ENTITIES: readonly Entity[] = [];

export class SwarmCoopMenuSystem extends System {
    private _settingsMenus = this.createEntityQuery([SwarmSettingsMenu]);
    private _buttons = this.createEntityQuery([SwarmCoopButton]);
    private _actions!: ProjectInputActions;
    private _input!: CoopMenuInput;
    private readonly _parts = new CoopMenuParts();
    private readonly _address = new CoopAddressInput();
    private _open = false;
    private _addressShown = false;
    private _childOrderPending = false;
    private _shownView: SwarmCoopView | undefined;
    private _focusPending: Entity = NULL_ENTITY;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmSettingsMenuSystem, SwarmCoopSessionSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TitleSelectSystem, SwarmControlSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this._actions = projectInputActionsOf(this.world);
        this._input = new CoopMenuInput(this.world, this._parts, this._address, this._actions);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState), session = coopSessionOf(this.world), input = this.world.resources.get(Input);
        showTitleCoopButtons(this.world, this._buttons);
        if (!this._open) {
            if (this.opens(state, session, input)) this.open();
            return;
        }
        if (!this._parts.find(this.world)) return;
        if (this._childOrderPending && orderMenuChildren(this.world, this._parts.entities)) this._childOrderPending = false;
        if (!this._addressShown) {
            this._address.begin(this.world, this._parts);
            this._addressShown = true;
        }
        if (session.stage === SwarmCoopStage.Playing || (state.phase !== SwarmPhase.Title && session.notice === undefined)) {
            this.close();
            return;
        }
        const view = coopViewOf(session);
        this.present(view, session);
        if (this._focusPending !== NULL_ENTITY && focusedWhenShown(this.world, this._focusPending)) this._focusPending = NULL_ENTITY;
        if (this._input.closes(view, session, input)) this.close();
    }

    private opens(state: SwarmState, session: SwarmCoopSession, input: Input): boolean {
        if (state.phase !== SwarmPhase.Title || this._settingsMenus.hasEntity()) return false;
        if (session.notice !== undefined) return this.world.resources.tryGet(SceneLoader)?.active()?.path === TITLE_SCENE_FILE;
        return input.actionPressed(this._actions.openCoop) || clickedCoopAction(this.world) === SwarmCoopAction.Open;
    }

    private open(): void {
        const prefab = requirePrefab(this.world.resources.get(SwarmConfig).coop.menu.prefab, MENU_PREFAB_FIELD, SWARM_CONFIG_FILE);
        const spawner = this.world.resources.get(PrefabSpawner);
        if (spawner.templateOf(prefab).rootComponentDefaults(SwarmCoopMenu) === undefined) {
            throw new Error(`Prefab "${prefab.sourcePath}" (${MENU_PREFAB_FIELD}) needs a SwarmCoopMenu on its root entity`);
        }
        this._parts.reset(spawner.spawn(commandBufferOf(this.world), prefab).entities);
        this._open = true;
        this._addressShown = false;
        this._childOrderPending = true;
        this._shownView = undefined;
        playUiConfirmSound(this.world);
    }

    private close(): void {
        const buffer = commandBufferOf(this.world), entityManager = this.world.entityManager;
        for (const entity of this._parts.entities) {
            if (entityManager.exists(entity)) buffer.destroyEntity(entity);
        }
        this._parts.reset(NO_MENU_ENTITIES);
        this._open = false;
        this._focusPending = NULL_ENTITY;
    }

    private present(view: SwarmCoopView, session: SwarmCoopSession): void {
        const config = this.world.resources.get(SwarmConfig);
        const texts = new CoopMenuTexts(this.world, this._parts, config.coop.menu, hintValuesFor(config.hud.hints, lastInputDeviceOf(this.world)));
        texts.showView(view);
        if (view !== this._shownView) {
            this._shownView = view;
            this._focusPending = this.primaryControlOf(view);
        }
        if (view === SwarmCoopView.Busy) texts.showBusy(session);
        else if (view === SwarmCoopView.Notice) texts.showNotice(session);
        else {
            this._address.follow(this.world, this._parts);
            texts.showHostButton();
            texts.showJoin({recent: this._address.recent, problem: this._address.problem});
        }
    }

    private primaryControlOf(view: SwarmCoopView): Entity {
        if (view === SwarmCoopView.Busy) return this._parts.button(SwarmCoopAction.Cancel);
        if (view === SwarmCoopView.Notice) return this._parts.button(SwarmCoopAction.Ok);
        return this._parts.address;
    }
}
