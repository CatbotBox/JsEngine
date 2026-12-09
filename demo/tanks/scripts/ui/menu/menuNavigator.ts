import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import type {Input} from "@jsengine/engine/input";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {clickedMenuAction, focusedMenuAction, focusMenuAction, moveMenuFocus, NEXT_BUTTON, orderMenuChildren, PREVIOUS_BUTTON} from "./menuButtons";
import type {TanksMenuAction} from "./menuComponents";

const NO_ENTITIES: readonly Entity[] = [];

export class MenuNavigator {
    private readonly _buttons: Entity[] = [];
    private _root: Entity = NULL_ENTITY;
    private _spawnedEntities: readonly Entity[] = NO_ENTITIES;
    private _focusPending: TanksMenuAction | undefined;
    private _childOrderPending = false;

    public get root(): Entity {
        return this._root;
    }

    public get spawnedEntities(): readonly Entity[] {
        return this._spawnedEntities;
    }

    public bind(root: Entity, spawnedEntities: readonly Entity[], focus: TanksMenuAction): void {
        this._root = root;
        this._spawnedEntities = spawnedEntities;
        this._childOrderPending = spawnedEntities.length > 0;
        this._focusPending = focus;
    }

    public unbind(): void {
        this._root = NULL_ENTITY;
        this._spawnedEntities = NO_ENTITIES;
        this._childOrderPending = false;
        this._focusPending = undefined;
    }

    public focus(world: World, action: TanksMenuAction): void {
        this._focusPending = focusMenuAction(world, this._root, action, this._buttons) ? undefined : action;
    }

    public focusedAction(world: World): TanksMenuAction | undefined {
        return focusedMenuAction(world, this._root);
    }

    public chosenAction(world: World, input: Input, actions: ProjectInputActions): TanksMenuAction | undefined {
        if (this._root === NULL_ENTITY) return undefined;
        if (this._childOrderPending && orderMenuChildren(world, this._spawnedEntities)) this._childOrderPending = false;
        if (this._focusPending !== undefined && focusMenuAction(world, this._root, this._focusPending, this._buttons)) this._focusPending = undefined;
        const clicked = clickedMenuAction(world, this._root);
        if (clicked !== undefined) return clicked;
        const confirmed = input.actionPressed(actions.menuConfirm) ? focusedMenuAction(world, this._root) : undefined;
        if (confirmed !== undefined) return confirmed;
        if (input.actionPressed(actions.navigateDown)) moveMenuFocus(world, this._root, NEXT_BUTTON, this._buttons);
        else if (input.actionPressed(actions.navigateUp)) moveMenuFocus(world, this._root, PREVIOUS_BUTTON, this._buttons);
        return undefined;
    }
}
