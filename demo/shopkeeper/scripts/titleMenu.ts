import {commandBufferOf, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {NOT_IN_TREE, UiFocus, UiText, UiTreeIndex} from "@jsengine/engine/ui";
import {ShopMenuAction, ShopTitle} from "./components";
import {clickedMenuAction, focusedMenuAction, focusFirstMenuButton, moveMenuFocus} from "./menuButtons";
import {menuStepOf, NO_MENU_STEP} from "./menuInput";
import {ShopOpening, shopRunRequestsOf} from "./runRequests";
import {daysText} from "./shopRules";
import {hasSavedShop, restoreShopRecord} from "./shopSave";
import {ShopSystem} from "./shopSystem";
import {ShopState} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const TITLE_ROWS = {title: ShopTitle};
const NO_RECORD = 0;

export class ShopTitleSystem extends ShopSystem {
    private readonly _titles = this.createEntityQuery([ShopTitle]);
    private readonly _buttonOrder: Entity[] = [];
    private _actions!: ProjectInputActions;
    private _shownMenu: Entity = NULL_ENTITY;
    private _focusPending = false;
    private _continueShown = false;

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopState);
        this.requireAnyForUpdate(this._titles);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const title = this._titles.tryGetSingleton(TITLE_ROWS)?.title;
        if (title === undefined) return;
        if (title.menu !== this._shownMenu) {
            this.show(title);
            return;
        }
        if (this._focusPending && this.laidOutAsShown(title) && focusFirstMenuButton(this.world, title.menu, this._buttonOrder)) this._focusPending = false;
        const input = this.world.resources.get(Input), actions = this._actions;
        const action = clickedMenuAction(this.world) ?? (input.actionPressed(actions.confirm) ? focusedMenuAction(this.world) : undefined);
        if (action !== undefined) {
            this.activate(action);
            return;
        }
        if (input.actionPressed(actions.back)) {
            this.backOut(title);
            return;
        }
        const steps = menuStepOf(this.world, actions.navigateUp, actions.navigateDown);
        if (steps !== NO_MENU_STEP) moveMenuFocus(this.world, title.menu, steps, this._buttonOrder);
    }

    private show(title: ShopTitle): void {
        this._shownMenu = title.menu;
        this._focusPending = true;
        restoreShopRecord(this.world);
        const bestDays = this.world.resources.get(ShopState).bestDays;
        const buffer = commandBufferOf(this.world), entityManager = this.entityManager;
        const record = entityManager.getComponent<UiText>(title.record, UiText);
        if (record !== undefined) record.text = `Best: the deed in ${daysText(bestDays)}`;
        if (entityManager.exists(title.record)) buffer.setEnabledState(title.record, bestDays !== NO_RECORD);
        this._continueShown = entityManager.exists(title.continueButton) && hasSavedShop(this.world);
        if (entityManager.exists(title.continueButton)) buffer.setEnabledState(title.continueButton, this._continueShown);
    }

    private laidOutAsShown(title: ShopTitle): boolean {
        const tree = this.world.resources.tryGet(UiTreeIndex);
        return tree !== undefined && (tree.indexOf(title.continueButton) !== NOT_IN_TREE) === this._continueShown;
    }

    private activate(action: ShopMenuAction): void {
        switch (action) {
            case ShopMenuAction.Continue:
                shopRunRequestsOf(this.world).opening = ShopOpening.Continue;
                return;
            case ShopMenuAction.NewShop:
                shopRunRequestsOf(this.world).opening = ShopOpening.NewShop;
                return;
            case ShopMenuAction.Quit:
                this.world.requestQuit();
                return;
        }
    }

    private backOut(title: ShopTitle): void {
        const focus = this.world.resources.getOrCreate(UiFocus);
        if (focus.focused === title.quitButton) this.world.requestQuit();
        else if (this.entityManager.exists(title.quitButton)) focus.focus(title.quitButton);
    }
}
