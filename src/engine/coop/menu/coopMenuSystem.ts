import {BeforeTranslationSystemGroup, NetworkRoles, NULL_ENTITY, System} from "../../core";
import type {Entity, SystemCtor} from "../../core";
import {Input} from "../../input/input";
import {resolveInputAction, resolveInputActions} from "../../input/inputActionResolution";
import type {ResolvedInputActions} from "../../input/inputActionResolution";
import {NetworkClient} from "../../network/networkClient";
import {requirePrefab} from "../../scene/requirePrefab";
import {GameMenu, MENU_ACTION_NAMES, MenuAxis, MenuStep} from "../../ui/gameMenu/gameMenu";
import {cueMenu, MenuCue} from "../../ui/gameMenu/menuCues";
import {UiEvents} from "../../ui/input/uiEvents";
import {UiFocus} from "../../ui/input/uiFocus";
import {UiInteractable} from "../../ui/input/uiInteractable";
import {UiText} from "../../ui/node/uiText";
import {NOT_IN_TREE, UiTreeIndex} from "../../ui/node/uiTreeIndex";
import {showUiNode, writeUiText} from "../../ui/node/uiWrites";
import {UiTextField} from "../../ui/textField/uiTextField";
import {ANY_HOSTED_MODE, canHostCoop, coopSessionOf, CoopStage, hostCoop, joinCoop, leaveCoop} from "../coopSession";
import type {CoopNotice, CoopSession} from "../coopSession";
import {CoopSessionSystem} from "../coopSessionSystem";
import {joinOpenedMatch, quickPlay} from "../quickPlay/quickPlay";
import {isQuickPlayOffered} from "../quickPlay/quickPlayOffer";
import {COOP_MENU_ACTION_NAMES, CoopAddressEditor} from "./coopAddressEditor";
import type {CoopMenuActions} from "./coopAddressEditor";
import {CoopMenuAction, CoopMenuAddress, CoopMenuButton, CoopMenuPanel, CoopMenuPlace, CoopMenuText, CoopMenuTextRole, CoopMenuView, NO_HOST_INPUT} from "./coopMenuComponents";
import {CoopMenuState} from "./coopMenuState";
import {coopMenuTextIn, coopMenuViewOf, isCoopMenuHint} from "./coopMenuTexts";

const PLACE_PREFAB_FIELD = "CoopMenuPlace.prefab";
const PLACE_SCENE = "the scene that holds the CoopMenuPlace";
const NO_TEXT = "";
const HIDDEN = false;
const STEP_NAMES = {up: MENU_ACTION_NAMES.up, down: MENU_ACTION_NAMES.down, left: MENU_ACTION_NAMES.left, right: MENU_ACTION_NAMES.right} as const;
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
    private _steps: ResolvedInputActions<typeof STEP_NAMES> | undefined;
    private _shownView: CoopMenuView | undefined;
    private _shownNotice: CoopNotice | undefined;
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
        if (place !== undefined) joinOpenedMatch(this.world);
        const wanted = state.wanted || session.notice !== undefined || session.stage === CoopStage.FindingMatch;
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
        if (view !== this._shownView || session.notice !== this._shownNotice) this.switchTo(view);
        this._shownNotice = session.notice;
        this.showTexts(view, session);
        const chosen = this._menu.run(BACK_ACTIONS[view]);
        this.focusField();
        if (chosen !== undefined) this.choose(chosen, session, field);
        else if (view === CoopMenuView.Join) this.followJoinInput(session, field);
        else if (view === CoopMenuView.Notice && this.offersQuickPlayIn(view, session)) this.followNoticeInput();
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
        const startsOnQuickPlay = view === CoopMenuView.Join && this.hasQuickPlay();
        this._focusesField = view === CoopMenuView.Join && !startsOnQuickPlay;
        if (!this._focusesField) this._menu.focus(startsOnQuickPlay ? CoopMenuAction.QuickPlay : BACK_ACTIONS[view]);
        for (const entity of this._menu.entities) {
            const panel = entityManager.getComponent<CoopMenuPanel>(entity, CoopMenuPanel);
            if (panel !== undefined) showUiNode(this.world, entity, panel.view === view);
        }
    }

    private labelOf(action: CoopMenuAction): string {
        return this.world.entityManager.getComponent<UiText>(this._menu.buttonOf(action), UiText)?.text.trim() ?? NO_TEXT;
    }

    private offersQuickPlayIn(view: CoopMenuView, session: CoopSession): boolean {
        return isQuickPlayOffered(this.world) && (view !== CoopMenuView.Notice || session.noticeOffersQuickPlay);
    }

    private hasQuickPlay(): boolean {
        return isQuickPlayOffered(this.world) && this._menu.buttonOf(CoopMenuAction.QuickPlay) !== NULL_ENTITY;
    }

    private hidesHost(): boolean {
        return !canHostCoop(this.world) && this.hasQuickPlay();
    }

    private showTexts(view: CoopMenuView, session: CoopSession): void {
        const entityManager = this.world.entityManager, cannotHost = !canHostCoop(this.world), offersQuickPlay = this.offersQuickPlayIn(view, session), hidesHost = this.hidesHost();
        const hintRole = (view === CoopMenuView.Join ? hidesHost : offersQuickPlay) ? CoopMenuTextRole.QuickPlayHint : CoopMenuTextRole.Hint;
        const labels = {host: this.labelOf(CoopMenuAction.Host), quickPlay: this.labelOf(CoopMenuAction.QuickPlay)};
        for (const entity of this._menu.entities) {
            const role = entityManager.getComponent<CoopMenuText>(entity, CoopMenuText)?.role;
            if (role !== undefined && isCoopMenuHint(role)) {
                showUiNode(this.world, entity, role === hintRole);
                continue;
            }
            const text = role === undefined ? undefined : coopMenuTextIn(view, this.world, role, this._address, labels);
            if (text !== undefined) {
                writeUiText(this.world, entity, text);
                showUiNode(this.world, entity, text !== NO_TEXT && !(hidesHost && role === CoopMenuTextRole.HostNote));
            }
            const action = entityManager.getComponent<CoopMenuButton>(entity, CoopMenuButton)?.action;
            if (action === CoopMenuAction.QuickPlay) showUiNode(this.world, entity, offersQuickPlay);
            if (action === CoopMenuAction.Host && hidesHost) showUiNode(this.world, entity, HIDDEN);
            const interactable = action === CoopMenuAction.Host ? entityManager.getComponent<UiInteractable>(entity, UiInteractable) : undefined;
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
        const button = this.buttonOfInput(input);
        if (this.submitsAddress() || input.actionPressed(actions.join)) this.choose(CoopMenuAction.Join, session, field);
        else if (button?.action === CoopMenuAction.QuickPlay) this.quickPlay(button.hostedMode);
        else if (button !== undefined) this.host(button.hostedMode);
        else if (!this.stepsBesideQuickPlay(input) && this._address.editsWithPad(this.world, field, input, actions)) {
            this._focusesField ||= this.hasQuickPlay();
            cueMenu(this.world, MenuCue.Move);
        }
    }

    private steps(): ResolvedInputActions<typeof STEP_NAMES> {
        return this._steps ??= resolveInputActions(this.world, STEP_NAMES);
    }

    private stepsBesideQuickPlay(input: Input): boolean {
        if (!this.hasQuickPlay() || this._menu.focusedButton() === undefined) return false;
        const {left, right} = this.steps(), toNext = input.actionPressed(right);
        if (!toNext && !input.actionPressed(left)) return false;
        this._menu.step(toNext ? MenuStep.Next : MenuStep.Previous);
        return true;
    }

    private followNoticeInput(): void {
        const input = this.world.resources.get(Input), {up, down, left, right} = this.steps();
        if (input.actionPressed(right) || input.actionPressed(down)) this._menu.step(MenuStep.Next);
        else if (input.actionPressed(left) || input.actionPressed(up)) this._menu.step(MenuStep.Previous);
    }

    private submitsAddress(): boolean {
        const resources = this.world.resources, keepsFocus = resources.getOrCreate(UiFocus).focused === this._field;
        return keepsFocus && resources.tryGet(UiEvents)?.of("submit").some(({target}) => target === this._field) === true;
    }

    private buttonOfInput(input: Input): Readonly<CoopMenuButton> | undefined {
        const offersQuickPlay = isQuickPlayOffered(this.world), hidesHost = this.hidesHost();
        for (const entity of this._menu.entities) {
            const button = this.world.entityManager.getComponent<CoopMenuButton>(entity, CoopMenuButton);
            if (button === undefined || button.hostInput === NO_HOST_INPUT || (button.action === CoopMenuAction.QuickPlay ? !offersQuickPlay : hidesHost)) continue;
            if (input.actionPressed(resolveInputAction(this.world, button.hostInput))) return button;
        }
        return undefined;
    }

    private choose(action: CoopMenuAction, session: CoopSession, field: UiTextField): void {
        switch (action) {
            case CoopMenuAction.Join:
                this.join(field);
                return;
            case CoopMenuAction.Host:
                this.host(this.chosenMode());
                return;
            case CoopMenuAction.QuickPlay:
                this.quickPlay(this.modeToSearch(session));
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

    private chosenMode(): string {
        return this.world.entityManager.getComponent<CoopMenuButton>(this._menu.chosen, CoopMenuButton)?.hostedMode ?? ANY_HOSTED_MODE;
    }

    private modeToSearch({notice, hostedMode}: CoopSession): string {
        const endedMode = notice === undefined ? ANY_HOSTED_MODE : hostedMode;
        return endedMode === ANY_HOSTED_MODE ? this.chosenMode() : endedMode;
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

    private quickPlay(mode: string): void {
        cueMenu(this.world, MenuCue.Confirm);
        quickPlay(this.world, mode);
    }
}

export const COOP_MENU_SYSTEMS: readonly SystemCtor<System>[] = [CoopMenuSystem];
