import type {Entity, World} from "@jsengine/engine/core";
import type {Input} from "@jsengine/engine/input";
import {requirePrefab} from "@jsengine/engine/scene";
import {MarbleConfig} from "../generated/config";
import type {ProjectInputActions} from "../generated/inputActions";
import {MarbleMenuAction} from "./menuComponents";
import {actionSteps, chosenMenuEntity, enabledMenuButtonOf, MenuButtonFinder, MenuStep, moveMenuFocus, SpawnedMenu} from "./menus";
import {MARBLE_CONFIG_FILE} from "./sceneFlow";

export const ResetAnswer = {
    Pending: "pending",
    Reset: "reset",
    Cancel: "cancel",
} as const;

export type ResetAnswer = typeof ResetAnswer[keyof typeof ResetAnswer];

const RESET_CONFIRM_PREFAB_FIELD = "MarbleConfig.resetConfirmPrefab";
const NO_STEPS = 0;

export function backPressed(input: Input, actions: ProjectInputActions): boolean {
    return input.actionPressed(actions.pause) || input.actionPressed(actions.menuBack) || input.actionPressed(actions.quitFromTitle);
}

export class ResetConfirmDialog {
    private readonly _menu = new SpawnedMenu();
    private readonly _focusOrder: Entity[] = [];
    private _focusPending = false;

    public constructor(private readonly _finder: Pick<MenuButtonFinder<never>, "focus">) {
    }

    public get isOpen(): boolean {
        return this._menu.isOpen;
    }

    public open(world: World): void {
        this._menu.open(world, requirePrefab(world.resources.get(MarbleConfig).resetConfirmPrefab, RESET_CONFIRM_PREFAB_FIELD, MARBLE_CONFIG_FILE));
        this._focusPending = true;
    }

    public close(world: World): void {
        this._menu.close(world);
        this._focusPending = false;
    }

    public answer(world: World, input: Input, actions: ProjectInputActions): ResetAnswer {
        if (!this._menu.settle(world)) return ResetAnswer.Pending;
        if (this._focusPending && this._finder.focus(world, MarbleMenuAction.CancelReset)) this._focusPending = false;
        const chosen = enabledMenuButtonOf(world, chosenMenuEntity(world, input, actions.menuConfirm))?.action;
        if (chosen === MarbleMenuAction.ConfirmReset) return ResetAnswer.Reset;
        if (chosen === MarbleMenuAction.CancelReset || backPressed(input, actions)) return ResetAnswer.Cancel;
        const root = this._menu.root;
        if (input.actionPressed(actions.navigateDown) || actionSteps(world, input, actions.navigateRight) > NO_STEPS) moveMenuFocus(world, root, MenuStep.Next, this._focusOrder);
        else if (input.actionPressed(actions.navigateUp) || actionSteps(world, input, actions.navigateLeft) > NO_STEPS) moveMenuFocus(world, root, MenuStep.Previous, this._focusOrder);
        return ResetAnswer.Pending;
    }
}
