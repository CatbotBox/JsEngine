import type {Entity, World} from "@jsengine/engine/core";
import type {Input} from "@jsengine/engine/input";
import {requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {MarbleConfig} from "../generated/config";
import type {ProjectInputActions} from "../generated/inputActions";
import {CoveringPanel} from "./coveringPanel";
import {MarbleMenuAction} from "./menuComponents";
import {actionSteps, backPressed, chosenMenuEntity, enabledMenuButtonOf, MenuStep, navigateMenu} from "./menus";
import type {MenuButtonFinder} from "./menus";
import {MARBLE_CONFIG_FILE} from "./sceneFlow";

export const ConfirmAnswer = {
    Pending: "pending",
    Confirmed: "confirmed",
    Cancelled: "cancelled",
} as const;

export type ConfirmAnswer = typeof ConfirmAnswer[keyof typeof ConfirmAnswer];

export interface ConfirmChoices {
    readonly prefabField: string;
    readonly prefabOf: (config: MarbleConfig) => PrefabAsset | undefined;
    readonly confirm: MarbleMenuAction;
    readonly cancel: MarbleMenuAction;
}

export const RESET_CHOICES: ConfirmChoices = {
    prefabField: "MarbleConfig.resetConfirmPrefab",
    prefabOf: config => config.resetConfirmPrefab,
    confirm: MarbleMenuAction.ConfirmReset,
    cancel: MarbleMenuAction.CancelReset,
};

export const ABANDON_CHOICES: ConfirmChoices = {
    prefabField: "MarbleConfig.marathon.abandonConfirmPrefab",
    prefabOf: config => config.marathon.abandonConfirmPrefab,
    confirm: MarbleMenuAction.ConfirmAbandon,
    cancel: MarbleMenuAction.CancelAbandon,
};

const NO_STEPS = 0;

export class ConfirmDialog {
    private readonly _panel = new CoveringPanel();
    private readonly _focusOrder: Entity[] = [];
    private _focusPending = false;

    public constructor(private readonly _finder: Pick<MenuButtonFinder<never>, "focus">, private readonly _choices: ConfirmChoices) {
    }

    public get isOpen(): boolean {
        return this._panel.isOpen;
    }

    public open(world: World, chosen: Entity): void {
        this._panel.open(world, requirePrefab(this._choices.prefabOf(world.resources.get(MarbleConfig)), this._choices.prefabField, MARBLE_CONFIG_FILE), chosen);
        this._focusPending = true;
    }

    public close(world: World): void {
        this._panel.close(world);
        this._focusPending = false;
    }

    public answer(world: World, input: Input, actions: ProjectInputActions): ConfirmAnswer {
        if (!this._panel.menu.isSpawned(world)) return ConfirmAnswer.Pending;
        if (this._focusPending && this._finder.focus(world, this._choices.cancel)) this._focusPending = false;
        const chosen = enabledMenuButtonOf(world, chosenMenuEntity(world, input, actions.menuConfirm))?.action;
        if (chosen === this._choices.confirm) return ConfirmAnswer.Confirmed;
        if (chosen === this._choices.cancel || backPressed(input, actions)) return ConfirmAnswer.Cancelled;
        const root = this._panel.menu.root;
        if (input.actionPressed(actions.navigateDown) || actionSteps(world, input, actions.navigateRight) > NO_STEPS) navigateMenu(world, root, MenuStep.Next, this._focusOrder);
        else if (input.actionPressed(actions.navigateUp) || actionSteps(world, input, actions.navigateLeft) > NO_STEPS) navigateMenu(world, root, MenuStep.Previous, this._focusOrder);
        return ConfirmAnswer.Pending;
    }
}
