import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import type {Input} from "@jsengine/engine/input";
import {UiFocus} from "@jsengine/engine/ui";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {clickedMenuAction, focusedMenuAction, focusMenuAction, hoveredMenuButton, menuButtonsOf, movesMenuFocus, NEXT_BUTTON, PREVIOUS_BUTTON} from "./menuButtons";
import type {TanksMenuAction} from "./menuComponents";
import {claimedActionPressed, PointerMoves, pressesDisabledButton, tabMovedFocus, takesFocus} from "./menuInput";
import {MenuSound, playMenuSound} from "./menuSounds";

export const MenuPlacement = {
    Panel: "panel",
    Modal: "modal",
} as const;

export type MenuPlacement = typeof MenuPlacement[keyof typeof MenuPlacement];

const NO_ENTITIES: readonly Entity[] = [];

export class MenuNavigator {
    private readonly _buttons: Entity[] = [];
    private readonly _pointerMoves = new PointerMoves();
    private _root: Entity = NULL_ENTITY;
    private _spawnedEntities: readonly Entity[] = NO_ENTITIES;
    private _focusPending: TanksMenuAction | undefined;

    public constructor(private readonly _placement: MenuPlacement = MenuPlacement.Panel) {
    }

    public get root(): Entity {
        return this._root;
    }

    public get spawnedEntities(): readonly Entity[] {
        return this._spawnedEntities;
    }

    public bind(root: Entity, spawnedEntities: readonly Entity[], focus: TanksMenuAction): void {
        this._root = root;
        this._spawnedEntities = spawnedEntities;
        this._focusPending = focus;
    }

    public unbind(): void {
        this._root = NULL_ENTITY;
        this._spawnedEntities = NO_ENTITIES;
        this._focusPending = undefined;
    }

    public focus(world: World, action: TanksMenuAction): void {
        this._focusPending = focusMenuAction(world, this._root, action, this._buttons) ? undefined : action;
    }

    public backsOutFrom(world: World, action: TanksMenuAction): boolean {
        const focus = world.resources.getOrCreate(UiFocus), before = focus.focused, leaves = this.focusedAction(world) === action;
        this.focus(world, action);
        if (leaves || focus.focused !== before) playMenuSound(world, MenuSound.Back);
        return leaves;
    }

    public focusedAction(world: World): TanksMenuAction | undefined {
        return focusedMenuAction(world, this._root);
    }

    public chosenAction(world: World, input: Input, actions: ProjectInputActions): TanksMenuAction | undefined {
        if (this._root === NULL_ENTITY) return undefined;
        if (this._focusPending !== undefined && focusMenuAction(world, this._root, this._focusPending, this._buttons)) this._focusPending = undefined;
        this.showFocus(world);
        const pointerMoved = this._pointerMoves.follow(input);
        const clicked = clickedMenuAction(world, this._root);
        if (clicked !== undefined) return clicked;
        const confirmed = input.actionPressed(actions.menuConfirm) ? focusedMenuAction(world, this._root) : undefined;
        if (confirmed !== undefined) return confirmed;
        if (pressesDisabledButton(world, input, menuButtonsOf(world, this._root, this._buttons))) playMenuSound(world, MenuSound.Denied);
        else if (this.movesFocus(world, input, actions, pointerMoved)) playMenuSound(world, MenuSound.Move);
        return undefined;
    }

    private showFocus(world: World): void {
        const focus = world.resources.getOrCreate(UiFocus);
        if (!focus.focusVisible && this.focusedAction(world) !== undefined) focus.focus(focus.focused);
    }

    private movesFocus(world: World, input: Input, actions: ProjectInputActions, pointerMoved: boolean): boolean {
        if (this.pressesNext(input, actions)) return movesMenuFocus(world, this._root, NEXT_BUTTON, this._buttons);
        if (this.pressesPrevious(input, actions)) return movesMenuFocus(world, this._root, PREVIOUS_BUTTON, this._buttons);
        return tabMovedFocus(world, input) || (pointerMoved && takesFocus(world, hoveredMenuButton(world, this._root)));
    }

    private pressesNext(input: Input, actions: ProjectInputActions): boolean {
        if (this._placement === MenuPlacement.Panel) return input.actionPressed(actions.navigateDown);
        return claimedActionPressed(input, actions.navigateDown) || claimedActionPressed(input, actions.navigateRight);
    }

    private pressesPrevious(input: Input, actions: ProjectInputActions): boolean {
        if (this._placement === MenuPlacement.Panel) return input.actionPressed(actions.navigateUp);
        return claimedActionPressed(input, actions.navigateUp) || claimedActionPressed(input, actions.navigateLeft);
    }
}
