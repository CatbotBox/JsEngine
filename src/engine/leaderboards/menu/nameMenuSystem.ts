import {BeforeTranslationSystemGroup, NetworkRoles, NULL_ENTITY, System} from "../../core";
import type {Component, ComponentCtor, Entity, SystemCtor} from "../../core";
import {Input} from "../../input/input";
import {Key} from "../../input/key";
import {InputDevice, lastInputDeviceOf} from "../../input/lastInputDevice";
import {LastInputDeviceSystem} from "../../input/lastInputDeviceSystem";
import {playerNameOf} from "../../online/playerName";
import {GameMenu, MenuAxis} from "../../ui/gameMenu/gameMenu";
import {cueMenu, MenuCue} from "../../ui/gameMenu/menuCues";
import {UiEvents} from "../../ui/input/uiEvents";
import {UiFocus} from "../../ui/input/uiFocus";
import {NOT_IN_TREE, UiTreeIndex} from "../../ui/node/uiTreeIndex";
import {showUiNode, writeUiText} from "../../ui/node/uiWrites";
import {UiTextField} from "../../ui/textField/uiTextField";
import {leaderboardsOf} from "../leaderboards";
import {leaderboardSettingsOf} from "../leaderboardSettings";
import {beginName, deleteFromName, keepNameAllowed, SPACE, typeIntoName, typeLetterIntoName} from "./nameFieldEdit";
import {NameLetterGrid} from "./nameLetterGrid";
import {NameMenuAction, NameMenuButton, NameMenuField, NameMenuLetters, NameMenuText, NameMenuTextRole} from "./nameMenuComponents";
import {NameMenuState} from "./nameMenuState";

const NO_TEXT = "";

function isChoice({action}: Readonly<NameMenuButton>): boolean {
    return action === NameMenuAction.Save || action === NameMenuAction.Cancel;
}

export class NameMenuSystem extends System {
    private readonly _menu = new GameMenu(this, NameMenuButton, MenuAxis.None);
    private readonly _grid = new NameLetterGrid();
    private _field: Entity = NULL_ENTITY;
    private _letters: Entity = NULL_ENTITY;
    private _choices: readonly Entity[] = [];
    private _shownDevice: InputDevice | undefined;
    private _focusesField = false;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [LastInputDeviceSystem];
    }

    protected override onCreate(): void {
        this.world.resources.getOrCreate(NameMenuState);
    }

    onUpdate(): void {
        const state = this.world.resources.get(NameMenuState);
        if (!this._menu.isOpen) {
            this._shownDevice = undefined;
            if (state.wantedPrefab !== undefined) state.root = this._menu.openOver(state.wantedPrefab).root;
        } else if (this._menu.isSpawned) {
            if (this._shownDevice === undefined) this.begin(state);
            state.wantedPrefab = undefined;
            this.run();
        }
    }

    private run(): void {
        if (!this.takesTypedText()) this.followMenu();
        if (this._menu.isOpen) this.followDevice();
    }

    private begin(state: NameMenuState): void {
        const world = this.world, settings = leaderboardSettingsOf(world), entityManager = this.entityManager;
        this._field = this.entityWith(NameMenuField);
        this._letters = this.entityWith(NameMenuLetters);
        this._choices = this._menu.entities.filter(entity => {
            const button = entityManager.getComponent<NameMenuButton>(entity, NameMenuButton);
            return button !== undefined && isChoice(button);
        });
        const field = this.textField();
        beginName(field, state.wantedPrefab === undefined ? field.text : leaderboardsOf(world).playerName);
        state.root = this._menu.root;
        for (const entity of this._menu.entities) {
            const role = entityManager.getComponent<NameMenuText>(entity, NameMenuText)?.role;
            if (role !== undefined) writeUiText(world, entity, role === NameMenuTextRole.Heading ? settings.nameHeading : settings.nameNote);
        }
        this._grid.fill(world, this._letters, entityManager.getComponent<NameMenuLetters>(this._letters, NameMenuLetters)!);
        this.showFor(lastInputDeviceOf(world));
    }

    private entityWith(marker: ComponentCtor<Component>): Entity {
        const found = this._menu.entities.find(entity => this.entityManager.hasComponent(entity, marker));
        if (found === undefined) throw new Error(`The name menu's prefab needs a ${marker.name}`);
        return found;
    }

    private textField(): UiTextField {
        const field = this.entityManager.getComponent<UiTextField>(this._field, UiTextField);
        if (field === undefined) throw new Error("The name menu's prefab needs its NameMenuField on an entity with a UiTextField");
        return field;
    }

    private uiFocus(): UiFocus {
        return this.world.resources.getOrCreate(UiFocus);
    }

    private followDevice(): void {
        const device = lastInputDeviceOf(this.world);
        if (device !== this._shownDevice && !this.world.resources.get(Input).holdsKeyOrButton) this.showFor(device);
    }

    private showFor(device: InputDevice): void {
        const usesKeyboard = device === InputDevice.Keyboard, focus = this.uiFocus();
        this._shownDevice = device;
        showUiNode(this.world, this._letters, !usesKeyboard);
        this._focusesField = usesKeyboard && focus.focused !== this._field;
        const tappedField = device === InputDevice.Touch && focus.focused === this._field && !focus.focusVisible;
        if (!usesKeyboard && !tappedField && this._menu.focusedButton() === undefined) this.focusFirstChoice();
    }

    private focusFirstChoice(): void {
        this._menu.focus(playerNameOf(this.textField().text) === undefined ? NameMenuAction.Letter : NameMenuAction.Save);
    }

    private takesTypedText(): boolean {
        const input = this.world.resources.get(Input);
        if (this.uiFocus().focused === this._field) return false;
        const typed = input.events.map(event => event.type === "text" ? event.text : NO_TEXT).join(NO_TEXT);
        if (typed.trim() === NO_TEXT) return false;
        typeIntoName(this.world, this._field, typed);
        input.claimKeyboard();
        this._focusesField = true;
        this.focusField();
        return true;
    }

    private followMenu(): void {
        const world = this.world, chosen = this._menu.run(NameMenuAction.Cancel);
        this.focusField();
        keepNameAllowed(world, this._field);
        if (chosen !== undefined) this.choose(chosen);
        else if (this.submitsField()) this.save();
        else if (this.hasFieldEvent("cancel")) this.cancelFromField();
        else if (this._shownDevice !== InputDevice.Keyboard) this.navigate();
    }

    private focusField(): void {
        if (!this._focusesField || this.world.resources.get(UiTreeIndex).indexOf(this._field) === NOT_IN_TREE) return;
        this._focusesField = false;
        this.uiFocus().focus(this._field);
    }

    private hasFieldEvent(type: "submit" | "cancel"): boolean {
        return this.world.resources.tryGet(UiEvents)?.of(type).some(({target}) => target === this._field) === true;
    }

    private submitsField(): boolean {
        const pressesEnter = this.world.resources.get(Input).events.some(event => event.type === "keyDown" && event.key === Key.Enter && !event.repeat);
        return pressesEnter && this.uiFocus().focused === this._field && this.hasFieldEvent("submit");
    }

    private cancelFromField(): void {
        cueMenu(this.world, MenuCue.Back);
        this._menu.close();
    }

    private navigate(): void {
        const focus = this.uiFocus(), wanted = this._grid.neighbourWanted(this.world, focus.focused, this._choices);
        if (wanted === undefined || wanted === focus.focused) return;
        if (wanted === NULL_ENTITY) this.focusFirstChoice();
        else focus.focus(wanted);
        cueMenu(this.world, MenuCue.Move);
    }

    private choose(action: NameMenuAction): void {
        const world = this.world;
        switch (action) {
            case NameMenuAction.Save:
                this.save();
                return;
            case NameMenuAction.Cancel:
                this._menu.close();
                return;
            case NameMenuAction.Letter:
                this.cueEdit(typeLetterIntoName(world, this._field, this.entityManager.getComponent<NameMenuButton>(this._menu.chosen, NameMenuButton)!.character));
                return;
            case NameMenuAction.Space:
                this.cueEdit(typeIntoName(world, this._field, SPACE));
                return;
            case NameMenuAction.Delete:
                this.cueEdit(deleteFromName(world, this._field));
                return;
        }
    }

    private cueEdit(changed: boolean): void {
        cueMenu(this.world, changed ? MenuCue.Confirm : MenuCue.Denied);
    }

    private save(): void {
        const saved = leaderboardsOf(this.world).rename(this.textField().text);
        cueMenu(this.world, saved ? MenuCue.Confirm : MenuCue.Denied);
        if (saved) this._menu.close();
    }
}

export const NAME_MENU_SYSTEMS: readonly SystemCtor<System>[] = [NameMenuSystem];
