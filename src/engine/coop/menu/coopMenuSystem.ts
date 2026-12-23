import {BeforeTranslationSystemGroup, NetworkRoles, NULL_ENTITY, System} from "../../core";
import type {Entity, SystemCtor} from "../../core";
import {Input} from "../../input/input";
import {resolveInputAction, resolveInputActions} from "../../input/inputActionResolution";
import {NetworkClient} from "../../network/networkClient";
import {requirePrefab} from "../../scene/requirePrefab";
import {GameMenu, MenuAxis} from "../../ui/gameMenu/gameMenu";
import {cueMenu, MenuCue} from "../../ui/gameMenu/menuCues";
import {UiEvents} from "../../ui/input/uiEvents";
import {UiFocus} from "../../ui/input/uiFocus";
import {UiInteractable} from "../../ui/input/uiInteractable";
import {UiText} from "../../ui/node/uiText";
import {NOT_IN_TREE, UiTreeIndex} from "../../ui/node/uiTreeIndex";
import {showUiNode, writeUiText} from "../../ui/node/uiWrites";
import {UiTextField} from "../../ui/textField/uiTextField";
import {ANY_HOSTED_MODE, canHostCoop, coopSessionOf, CoopStage, hostCoop, joinCoop, leaveCoop} from "../coopSession";
import type {CoopSession} from "../coopSession";
import {CoopSessionSystem} from "../coopSessionSystem";
import {COOP_MENU_ACTION_NAMES, CoopAddressEditor} from "./coopAddressEditor";
import type {CoopMenuActions} from "./coopAddressEditor";
import {CoopMenuAction, CoopMenuAddress, CoopMenuButton, CoopMenuPanel, CoopMenuPlace, CoopMenuText, CoopMenuView, NO_HOST_INPUT} from "./coopMenuComponents";
import {CoopMenuState} from "./coopMenuState";
import {coopMenuTextIn, coopMenuViewOf} from "./coopMenuTexts";

const PLACE_PREFAB_FIELD = "CoopMenuPlace.prefab";
const PLACE_SCENE = "the scene that holds the CoopMenuPlace";
const NO_TEXT = "";
const BACK_ACTIONS: Readonly<Record<CoopMenuView, CoopMenuAction>> = {
    [CoopMenuView.Join]: CoopMenuAction.Back,
    [CoopMenuView.Busy]: CoopMenuAction.Cancel,
    [CoopMenuView.Notice]: CoopMenuAction.Ok,
};

export class CoopMenuSystem extends System {
    private readonly _places = this.createEntityQuery([CoopMenuPlace]);
    private readonly _menu = new GameMenu(this, CoopMenuButton, MenuAxis.None);
    private readonly _address = new CoopAddressEditor();
    private _actions: CoopMenuActions | undefined;
    private _shownView: CoopMenuView | undefined;
    private _field: Entity = NULL_ENTITY;
    private _focusesField = false;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [CoopSessionSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
    }

    onUpdate(): void {
        const place = this._places.tryGetSingleton({place: CoopMenuPlace})?.place, session = coopSessionOf(this.world), state = this.world.resources.getOrCreate(CoopMenuState);
        const wanted = state.wanted || session.notice !== undefined;
        state.wanted = false;
        if (!this._menu.isOpen) {
            if (wanted && place !== undefined) state.root = this._menu.open(requirePrefab(place.prefab, PLACE_PREFAB_FIELD, PLACE_SCENE)).root;
            this._shownView = undefined;
        } else if (this._menu.isSpawned) {
            if (session.stage === CoopStage.Connected || place === undefined) this._menu.close();
            else this.run(session);
        }
    }

    private run(session: CoopSession): void {
        const view = coopMenuViewOf(session), field = this.addressField();
        if (this._shownView === undefined) this._address.begin(this.world, field);
        this._address.forgetSolvedProblem(field);
        if (view !== this._shownView) this.switchTo(view);
        this.showTexts(view);
        const chosen = this._menu.run(BACK_ACTIONS[view]);
        this.focusField();
        if (chosen !== undefined) this.choose(chosen, session, field);
        else if (view === CoopMenuView.Join) this.followJoinInput(session, field);
    }

    private addressField(): UiTextField {
        const entityManager = this.world.entityManager;
        if (!entityManager.exists(this._field)) this._field = this._menu.entities.find(entity => entityManager.hasComponent(entity, CoopMenuAddress)) ?? NULL_ENTITY;
        const field = entityManager.getComponent<UiTextField>(this._field, UiTextField);
        if (field === undefined) throw new Error("The co-op menu's prefab needs a CoopMenuAddress on an entity with a UiTextField, for the address to join");
        return field;
    }

    private switchTo(view: CoopMenuView): void {
        const entityManager = this.world.entityManager;
        this._shownView = view;
        this._focusesField = view === CoopMenuView.Join;
        if (!this._focusesField) this._menu.focus(BACK_ACTIONS[view]);
        for (const entity of this._menu.entities) {
            const panel = entityManager.getComponent<CoopMenuPanel>(entity, CoopMenuPanel);
            if (panel !== undefined) showUiNode(this.world, entity, panel.view === view);
        }
    }

    private showTexts(view: CoopMenuView): void {
        const entityManager = this.world.entityManager, cannotHost = !canHostCoop(this.world);
        const host = entityManager.getComponent<UiText>(this._menu.buttonOf(CoopMenuAction.Host), UiText)?.text.trim() ?? NO_TEXT;
        for (const entity of this._menu.entities) {
            const role = entityManager.getComponent<CoopMenuText>(entity, CoopMenuText)?.role;
            const text = role === undefined ? undefined : coopMenuTextIn(view, this.world, role, this._address, host);
            if (text !== undefined) {
                writeUiText(this.world, entity, text);
                showUiNode(this.world, entity, text !== NO_TEXT);
            }
            const hosts = entityManager.getComponent<CoopMenuButton>(entity, CoopMenuButton)?.action === CoopMenuAction.Host;
            const interactable = hosts ? entityManager.getComponent<UiInteractable>(entity, UiInteractable) : undefined;
            if (interactable !== undefined && interactable.disabled !== cannotHost) interactable.disabled = cannotHost;
        }
    }

    private focusField(): void {
        if (!this._focusesField || this.world.resources.get(UiTreeIndex).indexOf(this._field) === NOT_IN_TREE) return;
        this._focusesField = false;
        this.world.resources.getOrCreate(UiFocus).focus(this._field);
    }

    private followJoinInput(session: CoopSession, field: UiTextField): void {
        const input = this.world.resources.get(Input), actions = this._actions ??= resolveInputActions(this.world, COOP_MENU_ACTION_NAMES);
        const hostedMode = this.modeHostedByInput(input);
        if (this.submitsAddress() || input.actionPressed(actions.join)) this.choose(CoopMenuAction.Join, session, field);
        else if (hostedMode !== undefined) this.host(hostedMode);
        else if (this._address.editsWithPad(this.world, field, input, actions)) cueMenu(this.world, MenuCue.Move);
    }

    private submitsAddress(): boolean {
        const resources = this.world.resources, keepsFocus = resources.getOrCreate(UiFocus).focused === this._field;
        return keepsFocus && resources.tryGet(UiEvents)?.of("submit").some(({target}) => target === this._field) === true;
    }

    private modeHostedByInput(input: Input): string | undefined {
        for (const entity of this._menu.entities) {
            const button = this.world.entityManager.getComponent<CoopMenuButton>(entity, CoopMenuButton);
            if (button !== undefined && button.hostInput !== NO_HOST_INPUT && input.actionPressed(resolveInputAction(this.world, button.hostInput))) return button.hostedMode;
        }
        return undefined;
    }

    private choose(action: CoopMenuAction, session: CoopSession, field: UiTextField): void {
        switch (action) {
            case CoopMenuAction.Join:
                this.join(field);
                return;
            case CoopMenuAction.Host:
                this.host(this.world.entityManager.getComponent<CoopMenuButton>(this._menu.chosen, CoopMenuButton)?.hostedMode ?? ANY_HOSTED_MODE);
                return;
            case CoopMenuAction.Cancel:
                leaveCoop(this.world);
                return;
            case CoopMenuAction.Ok:
                session.notice = undefined;
                this._menu.close();
                return;
            case CoopMenuAction.Back:
                this._menu.close();
                return;
        }
    }

    private join(field: UiTextField): void {
        const target = this._address.submit(this.world, field);
        cueMenu(this.world, target === undefined ? MenuCue.Denied : MenuCue.Confirm);
        if (target !== undefined) joinCoop(this.world, target);
    }

    private host(hostedMode: string): void {
        cueMenu(this.world, canHostCoop(this.world) ? MenuCue.Confirm : MenuCue.Denied);
        hostCoop(this.world, hostedMode);
    }
}

export const COOP_MENU_SYSTEMS: readonly SystemCtor<System>[] = [CoopMenuSystem];
