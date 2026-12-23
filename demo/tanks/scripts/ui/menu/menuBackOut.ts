import type {World} from "@jsengine/engine/core";
import {cueMenu, MenuCue} from "@jsengine/engine/ui/gameMenu";
import type {TanksMenuAction} from "./menuComponents";
import type {TanksMenu} from "./menuPage";

export function backsOutThrough(world: World, menu: TanksMenu, action: TanksMenuAction): boolean {
    const focusedBefore = menu.focusedAction(), leaves = focusedBefore === action;
    menu.focus(action);
    if (leaves || menu.focusedAction() !== focusedBefore) cueMenu(world, MenuCue.Back);
    return leaves;
}
