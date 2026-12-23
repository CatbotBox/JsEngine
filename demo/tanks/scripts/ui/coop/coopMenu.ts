import {CoopSessionSystem, coopSessionOf, CoopStage} from "@jsengine/engine/coop";
import type {CoopSession} from "@jsengine/engine/coop";
import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Input, ShownHintValues} from "@jsengine/engine/input";
import {NetworkClient} from "@jsengine/engine/network";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {projectInputActionsOf} from "../../../generated/inputActions";
import {TanksConfig, TanksPhase, TanksState} from "../../../generated/config";
import {TANKS_CONFIG_FILE} from "../../session";
import {activeScenePathOf, TITLE_SCENE_FILE} from "../../flow/runPhases";
import {titleMenuOf} from "../title/titleMenu";
import {TanksTitleMenuSystem} from "../title/titleMenuSystem";
import {TanksCoopAction, TanksCoopMenu, TanksCoopView} from "./coopComponents";
import {CoopMenuParts} from "./coopMenuParts";
import {CoopAddressInput} from "./coopAddressInput";
import {coopViewOf, CoopMenuTexts} from "./coopMenuViews";
import {focusedWhenShown} from "./coopMenuEvents";
import {CoopMenuInput} from "./coopMenuInput";

const MENU_PREFAB_FIELD = "TanksConfig.coop.menu.prefab";
const NO_MENU_ENTITIES: readonly Entity[] = [];

export class TanksCoopMenuSystem extends System {
    private _input!: CoopMenuInput;
    private readonly _parts = new CoopMenuParts();
    private readonly _address = new CoopAddressInput();
    private readonly _hints = new ShownHintValues();
    private _open = false;
    private _addressShown = false;
    private _shownView: TanksCoopView | undefined;
    private _focusPending: Entity = NULL_ENTITY;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [CoopSessionSystem, TanksTitleMenuSystem];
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
            if (this.opens(state, session)) this.open();
            return;
        }
        if (!this._parts.find(this.world)) return;
        if (!this._addressShown) {
            this._address.begin(this.world, this._parts);
            this._addressShown = true;
        }
        if (session.stage === CoopStage.Connected || !this.onTitle(state)) {
            this.close();
            return;
        }
        const view = coopViewOf(session);
        this.present(view, session);
        if (this._focusPending !== NULL_ENTITY && focusedWhenShown(this.world, this._focusPending)) this._focusPending = NULL_ENTITY;
        if (this._input.closes(view, session, this.world.resources.get(Input))) this.close();
    }

    private onTitle(state: TanksState): boolean {
        return state.phase === TanksPhase.Title && activeScenePathOf(this.world) === TITLE_SCENE_FILE;
    }

    private opens(state: TanksState, session: CoopSession): boolean {
        if (!this.onTitle(state)) {
            titleMenuOf(this.world).coopOpen = false;
            return false;
        }
        return titleMenuOf(this.world).coopOpen || session.notice !== undefined;
    }

    private open(): void {
        const prefab = requirePrefab(this.world.resources.get(TanksConfig).coop.menu.prefab, MENU_PREFAB_FIELD, TANKS_CONFIG_FILE);
        const spawner = this.world.resources.get(PrefabSpawner);
        if (spawner.templateOf(prefab).rootComponentDefaults(TanksCoopMenu) === undefined) {
            throw new Error(`Prefab "${prefab.sourcePath}" (${MENU_PREFAB_FIELD}) needs a TanksCoopMenu on its root entity`);
        }
        this._parts.reset(spawner.spawn(commandBufferOf(this.world), prefab).entities);
        this._open = true;
        titleMenuOf(this.world).coopOpen = true;
        this._addressShown = false;
        this._shownView = undefined;
    }

    private close(): void {
        const buffer = commandBufferOf(this.world), entityManager = this.world.entityManager;
        for (const entity of this._parts.entities) {
            if (entityManager.exists(entity)) buffer.destroyEntity(entity);
        }
        this._parts.reset(NO_MENU_ENTITIES);
        this._open = false;
        this._focusPending = NULL_ENTITY;
        titleMenuOf(this.world).coopOpen = false;
    }

    private present(view: TanksCoopView, session: CoopSession): void {
        const texts = new CoopMenuTexts(this.world, this._parts, this.world.resources.get(TanksConfig).coop.menu, this._hints.of(this.world, this.world.resources.get(TanksConfig).hud.hints));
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
