import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {NetworkClient} from "@jsengine/engine/network";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {projectInputActionsOf} from "../../../generated/inputActions";
import {TanksConfig, TanksPhase, TanksState} from "../../../generated/config";
import {TANKS_CONFIG_FILE} from "../../session";
import {activeScenePathOf, TITLE_SCENE_FILE} from "../../flow/runPhases";
import {orderMenuChildren} from "../menu/menuButtons";
import {TanksTitleMenuSystem} from "../title/titleMenuSystem";
import {TanksCoopAction, TanksCoopMenu, TanksCoopView} from "./coopComponents";
import {coopSessionOf, TanksCoopStage} from "./coopSession";
import type {TanksCoopSession} from "./coopSession";
import {TanksCoopSessionSystem} from "./coopSessionSystem";
import {CoopMenuParts} from "./coopMenuParts";
import {CoopAddressInput} from "./coopAddressInput";
import {coopViewOf, CoopMenuTexts} from "./coopMenuViews";
import {focusedWhenShown} from "./coopMenuEvents";
import {CoopMenuInput} from "./coopMenuInput";
import {ControlHintValues} from "../../hud/controlHints";

const MENU_PREFAB_FIELD = "TanksConfig.coop.menu.prefab";
const NO_MENU_ENTITIES: readonly Entity[] = [];

export class TanksCoopMenuSystem extends System {
    private _input!: CoopMenuInput;
    private readonly _parts = new CoopMenuParts();
    private readonly _address = new CoopAddressInput();
    private readonly _hints = new ControlHintValues();
    private _open = false;
    private _addressShown = false;
    private _childOrderPending = false;
    private _shownView: TanksCoopView | undefined;
    private _focusPending: Entity = NULL_ENTITY;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TanksCoopSessionSystem, TanksTitleMenuSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
        this.requireResourceForUpdate(TanksState);
        this.requireResourceForUpdate(TanksConfig);
        this._input = new CoopMenuInput(this.world, this._parts, this._address, projectInputActionsOf(this.world));
    }

    onUpdate(): void {
        const state = this.world.resources.get(TanksState), session = coopSessionOf(this.world);
        if (!this._open) {
            if (this.opens(state, session)) this.open(session);
            return;
        }
        if (!this._parts.find(this.world)) return;
        if (this._childOrderPending && orderMenuChildren(this.world, this._parts.entities)) this._childOrderPending = false;
        if (!this._addressShown) {
            this._address.begin(this.world, this._parts);
            this._addressShown = true;
        }
        if (session.stage === TanksCoopStage.Playing || !this.onTitle(state)) {
            this.close(session);
            return;
        }
        const view = coopViewOf(session);
        this.present(view, session);
        if (this._focusPending !== NULL_ENTITY && focusedWhenShown(this.world, this._focusPending)) this._focusPending = NULL_ENTITY;
        if (this._input.closes(view, session, this.world.resources.get(Input))) this.close(session);
    }

    private onTitle(state: TanksState): boolean {
        return state.phase === TanksPhase.Title && activeScenePathOf(this.world) === TITLE_SCENE_FILE;
    }

    private opens(state: TanksState, session: TanksCoopSession): boolean {
        if (!this.onTitle(state)) {
            session.menuOpen = false;
            return false;
        }
        return session.menuOpen || session.notice !== undefined;
    }

    private open(session: TanksCoopSession): void {
        const prefab = requirePrefab(this.world.resources.get(TanksConfig).coop.menu.prefab, MENU_PREFAB_FIELD, TANKS_CONFIG_FILE);
        const spawner = this.world.resources.get(PrefabSpawner);
        if (spawner.templateOf(prefab).rootComponentDefaults(TanksCoopMenu) === undefined) {
            throw new Error(`Prefab "${prefab.sourcePath}" (${MENU_PREFAB_FIELD}) needs a TanksCoopMenu on its root entity`);
        }
        this._parts.reset(spawner.spawn(commandBufferOf(this.world), prefab).entities);
        this._open = true;
        session.menuOpen = true;
        this._addressShown = false;
        this._childOrderPending = true;
        this._shownView = undefined;
    }

    private close(session: TanksCoopSession): void {
        const buffer = commandBufferOf(this.world), entityManager = this.world.entityManager;
        for (const entity of this._parts.entities) {
            if (entityManager.exists(entity)) buffer.destroyEntity(entity);
        }
        this._parts.reset(NO_MENU_ENTITIES);
        this._open = false;
        this._focusPending = NULL_ENTITY;
        session.menuOpen = false;
    }

    private present(view: TanksCoopView, session: TanksCoopSession): void {
        const texts = new CoopMenuTexts(this.world, this._parts, this.world.resources.get(TanksConfig).coop.menu, this._hints.of(this.world));
        texts.showView(view);
        if (view !== this._shownView) {
            this._shownView = view;
            this._focusPending = this.primaryControlOf(view);
        }
        if (view === TanksCoopView.Busy) texts.showBusy(session);
        else if (view === TanksCoopView.Notice) texts.showNotice(session);
        else {
            this._address.follow(this.world, this._parts);
            texts.showHostButtons();
            texts.showJoin({recent: this._address.recent, problem: this._address.problem});
        }
    }

    private primaryControlOf(view: TanksCoopView): Entity {
        if (view === TanksCoopView.Busy) return this._parts.button(TanksCoopAction.Cancel);
        if (view === TanksCoopView.Notice) return this._parts.button(TanksCoopAction.Ok);
        return this._parts.address;
    }
}
