import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import type {KeyDownEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {UiDropdown} from "./uiDropdown";
import {visibleOptionRows} from "./uiDropdownOptions";
import {
    chooseDropdownOption,
    closeDropdownPopup,
    highlightDropdownOption,
    openDropdownPopup,
    revealHighlightedOption,
} from "./uiDropdownPopup";
import {UiDropdownState} from "./uiDropdownState";
import {dropdownOf} from "./uiDropdownTarget";
import {dropdownThemeOf} from "./uiDropdownTheme";
import {acceptsUiInput} from "../input/uiInputTarget";
import type {UiKeyHandler} from "../input/uiKeyHandlers";
import {EMITS_CANCEL, WITHOUT_CANCEL} from "../popup/uiPopupClose";
import {NO_ROW_INDEX} from "../list/uiRowIndex";
import {navigatedRow} from "../list/uiRowNavigation";
import {extendedPrefix, isBlankText, typeAheadLive, typeAheadMatch} from "../list/uiTypeAhead";

const CONSUMED = true;
const NOT_CONSUMED = false;
const NO_POSITION = 0;

function togglesList(key: Key): boolean {
    return key === Key.Down || key === Key.Up;
}

function choosesHighlighted(key: Key): boolean {
    return key === Key.Enter || key === Key.Space;
}

export class UiDropdownKeys implements UiKeyHandler {
    private _clockMs = 0;

    public constructor(private readonly _world: World) {
    }

    public advanceClock(deltaMs: number): void {
        this._clockMs += deltaMs;
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        if (event.ctrl || event.meta) return NOT_CONSUMED;
        const entity = this.acceptingDropdown(focused);
        if (entity === NULL_ENTITY) return NOT_CONSUMED;
        const entityManager = this._world.entityManager;
        const dropdown = entityManager.getComponent<UiDropdown>(entity, UiDropdown)!;
        const state = entityManager.getComponent<UiDropdownState>(entity, UiDropdownState)!;
        const extendsTypedPrefix = event.key === Key.Space && !event.alt && typeAheadLive(state.typedPrefix, state.typedAtMs, this._clockMs);
        if (extendsTypedPrefix) return CONSUMED;
        if (state.popup === NULL_ENTITY) return this.closedKey(event, entity, dropdown);
        return this.openKey(event, entity, focused, dropdown, state);
    }

    public typed(text: string, focused: Entity): boolean {
        const entity = this.acceptingDropdown(focused);
        if (entity === NULL_ENTITY) return NOT_CONSUMED;
        const entityManager = this._world.entityManager;
        const dropdown = entityManager.getComponent<UiDropdown>(entity, UiDropdown)!;
        const state = entityManager.getComponent<UiDropdownState>(entity, UiDropdownState)!;
        const now = this._clockMs;
        if (isBlankText(text) && !typeAheadLive(state.typedPrefix, state.typedAtMs, now)) return NOT_CONSUMED;
        state.typedPrefix = extendedPrefix(state.typedPrefix, state.typedAtMs, now, text);
        state.typedAtMs = now;
        const open = state.popup !== NULL_ENTITY;
        const match = typeAheadMatch(dropdown.options, state.typedPrefix, open ? state.highlighted : dropdown.selected);
        if (match === NO_ROW_INDEX) return CONSUMED;
        if (open) this.highlight(entity, match);
        else chooseDropdownOption(this._world, entity, match, focused, NO_POSITION, NO_POSITION);
        return CONSUMED;
    }

    private acceptingDropdown(focused: Entity): Entity {
        const entity = dropdownOf(this._world, focused);
        return entity !== NULL_ENTITY && acceptsUiInput(this._world.entityManager, entity) ? entity : NULL_ENTITY;
    }

    private closedKey(event: KeyDownEvent, entity: Entity, dropdown: Readonly<UiDropdown>): boolean {
        if (event.alt) {
            if (!togglesList(event.key)) return NOT_CONSUMED;
            openDropdownPopup(this._world, entity);
            return CONSUMED;
        }
        if (event.shift) return NOT_CONSUMED;
        const target = navigatedRow(event.key, dropdown.selected, dropdown.options.length, this.pageRows(dropdown));
        if (target === undefined) return NOT_CONSUMED;
        chooseDropdownOption(this._world, entity, target, entity, NO_POSITION, NO_POSITION);
        return CONSUMED;
    }

    private openKey(event: KeyDownEvent, entity: Entity, focused: Entity, dropdown: Readonly<UiDropdown>, state: Readonly<UiDropdownState>): boolean {
        if (event.alt) {
            if (!togglesList(event.key)) return NOT_CONSUMED;
            this.chooseHighlighted(entity, state.highlighted);
            return CONSUMED;
        }
        if (event.shift) return NOT_CONSUMED;
        if (choosesHighlighted(event.key)) {
            this.chooseHighlighted(entity, state.highlighted);
            return CONSUMED;
        }
        if (event.key === Key.Escape) {
            if (focused !== entity) return NOT_CONSUMED;
            closeDropdownPopup(this._world, entity, EMITS_CANCEL);
            return CONSUMED;
        }
        const target = navigatedRow(event.key, state.highlighted, dropdown.options.length, this.pageRows(dropdown));
        if (target === undefined) return NOT_CONSUMED;
        this.highlight(entity, target);
        return CONSUMED;
    }

    private chooseHighlighted(entity: Entity, highlighted: number): void {
        closeDropdownPopup(this._world, entity, WITHOUT_CANCEL);
        chooseDropdownOption(this._world, entity, highlighted, entity, NO_POSITION, NO_POSITION);
    }

    private highlight(entity: Entity, index: number): void {
        highlightDropdownOption(this._world, entity, index);
        revealHighlightedOption(this._world, entity);
    }

    private pageRows(dropdown: Readonly<UiDropdown>): number {
        return visibleOptionRows(dropdownThemeOf(this._world), dropdown.options.length);
    }
}
