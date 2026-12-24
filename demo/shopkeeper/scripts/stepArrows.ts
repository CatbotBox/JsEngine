import type {Component, ComponentCtor, World} from "@jsengine/engine/core";
import {actionSteps, PointerButton} from "@jsengine/engine/input";
import {UiEvents, UiInteractable} from "@jsengine/engine/ui";
import {cueMenu, MenuCue} from "@jsengine/engine/ui/gameMenu";
import {ShopStepArrow} from "./components";
import type {ProjectInputActions} from "../generated/inputActions";

const NO_STEPS = 0;

export function clickedComponent<Clicked extends Component>(world: World, type: ComponentCtor<Clicked>): Readonly<Clicked> | undefined {
    const entityManager = world.entityManager;
    const click = world.resources.tryGet(UiEvents)?.of("click").find(({button, target}) => button === PointerButton.Left && entityManager.exists(target) && entityManager.isEnabled(target)
        && entityManager.hasComponent(target, type) && entityManager.getComponent<UiInteractable>(target, UiInteractable)?.disabled !== true);
    return click === undefined ? undefined : entityManager.getComponent<Clicked>(click.target, type);
}

export function sideStepsOf(world: World, {navigateLeft, navigateRight}: ProjectInputActions): number {
    return actionSteps(world, navigateRight) - actionSteps(world, navigateLeft);
}

export function clickedArrowStep(world: World): number {
    const arrow = clickedComponent(world, ShopStepArrow);
    if (arrow === undefined) return NO_STEPS;
    cueMenu(world, MenuCue.Confirm);
    return arrow.step;
}
