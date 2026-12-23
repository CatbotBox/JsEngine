import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {NOT_IN_TREE, UiFocus, UiTreeIndex} from "@jsengine/engine/ui";
import {ShopMenuAction, ShopTitle} from "./components";
import {clickedMenuAction, focusedMenuAction, focusFirstMenuButton, moveMenuFocus} from "./menuButtons";
import {menuStepOf, NO_MENU_STEP} from "./menuInput";
import {quittingOffered, quitWhereOffered} from "./quitting";
import {cycledDifficulty, difficultyAt} from "./runOptions";
import {ShopOpening, ShopPage, shopRunRequestsOf} from "./runRequests";
import {emptyShopRecordBook} from "./shopRecords";
import type {ShopRecordBook} from "./shopRecords";
import {bestDaysIn, daysText, NO_RECORD} from "./shopRules";
import {applySavedRunOptions, loadShopRecords, savedShopDifficulty, saveRunOptions} from "./shopSave";
import {playShopSound} from "./shopSounds";
import {ShopSystem} from "./shopSystem";
import {setUiShown, showUiText} from "./uiWrites";
import {ShopConfig, ShopRunOptions, ShopState} from "../generated/config";
import type {Difficulty} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const TITLE_ROWS = {title: ShopTitle};
const PREVIOUS_DIFFICULTY = -1;
const NEXT_DIFFICULTY = 1;
const NO_GUARD = 0;
const ASKS = true;
const SETTLED = false;
const NEW_SHOP_LABEL = "New shop";
const GIVE_UP_LABEL = "End the old shop?";
const NO_RECORD_TEXT = "No deed bought yet";

function termsOf(difficulty: Difficulty): string {
    const rent = difficulty.rent;
    return `Start ${difficulty.startingGold}g   Rent ${rent.firstDayGold}g, +${rent.risePerDayGold}g a day   Deed ${difficulty.deedGold}g`;
}

export class ShopTitleSystem extends ShopSystem {
    private readonly _titles = this.createEntityQuery([ShopTitle]);
    private readonly _buttonOrder: Entity[] = [];
    private _actions!: ProjectInputActions;
    private _records: ShopRecordBook = emptyShopRecordBook();
    private _shownMenu: Entity = NULL_ENTITY;
    private _focusPending = false;
    private _continueShown = false;
    private _pageOpened = false;
    private _asksToGiveUp = false;
    private _giveUpGuardMs = NO_GUARD;

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireResourceForUpdate(ShopState);
        this.requireResourceForUpdate(ShopRunOptions);
        this.requireAnyForUpdate(this._titles);
        this._actions = projectInputActionsOf(this.world);
        applySavedRunOptions(this.world);
    }

    onUpdate(): void {
        const title = this._titles.tryGetSingleton(TITLE_ROWS)?.title;
        if (title === undefined) return;
        if (shopRunRequestsOf(this.world).page !== ShopPage.None) {
            this._pageOpened = true;
            return;
        }
        if (this._pageOpened) this.showRecordsAgain(title);
        setUiShown(this.world, title.quitButton, quittingOffered(this.world));
        if (title.menu !== this._shownMenu) {
            this.show(title);
            return;
        }
        if (this._focusPending && this.laidOutAsShown(title) && focusFirstMenuButton(this.world, title.menu, this._buttonOrder)) this._focusPending = false;
        this._giveUpGuardMs = Math.max(NO_GUARD, this._giveUpGuardMs - this.world.time.deltaTimeMs);
        const input = this.world.resources.get(Input), actions = this._actions;
        const action = clickedMenuAction(this.world) ?? (input.actionPressed(actions.confirm) ? focusedMenuAction(this.world) : undefined);
        if (action !== undefined) {
            playShopSound(this.world, this.world.resources.get(ShopConfig).sounds.menuConfirm);
            this.activate(action, title);
            return;
        }
        if (input.actionPressed(actions.back)) {
            this.backOut(title);
            return;
        }
        const steps = menuStepOf(this.world, actions.navigateUp, actions.navigateDown);
        if (steps !== NO_MENU_STEP) {
            this.askToGiveUp(title, SETTLED);
            moveMenuFocus(this.world, title.menu, steps, this._buttonOrder);
        }
        const difficultySteps = menuStepOf(this.world, actions.navigateLeft, actions.navigateRight);
        if (difficultySteps !== NO_MENU_STEP) this.stepDifficulty(title, difficultySteps);
    }

    private show(title: ShopTitle): void {
        this._shownMenu = title.menu;
        this._asksToGiveUp = false;
        this._focusPending = true;
        this._records = loadShopRecords(this.world);
        this.showDifficulty(title);
        const savedDifficulty = savedShopDifficulty(this.world), entityManager = this.entityManager;
        this._continueShown = entityManager.exists(title.continueButton) && savedDifficulty !== undefined;
        if (savedDifficulty !== undefined) showUiText(this.world, title.continueButton, `Continue (${difficultyAt(this.world.resources.get(ShopConfig), savedDifficulty).name})`);
        setUiShown(this.world, title.continueButton, this._continueShown);
    }

    private showRecordsAgain(title: ShopTitle): void {
        this._pageOpened = false;
        this._records = loadShopRecords(this.world);
        this.showDifficulty(title);
    }

    private showDifficulty(title: ShopTitle): void {
        const difficulty = difficultyAt(this.world.resources.get(ShopConfig), this.world.resources.get(ShopRunOptions).difficulty);
        const bestDays = bestDaysIn(this._records, difficulty);
        showUiText(this.world, title.difficulty, difficulty.name);
        showUiText(this.world, title.difficultyTerms, termsOf(difficulty));
        showUiText(this.world, title.record, bestDays === NO_RECORD ? NO_RECORD_TEXT : `Best: the deed in ${daysText(bestDays)}`);
    }

    private stepDifficulty(title: ShopTitle, steps: number): void {
        const options = this.world.resources.get(ShopRunOptions);
        options.difficulty = cycledDifficulty(this.world.resources.get(ShopConfig), options.difficulty, steps);
        saveRunOptions(this.world);
        this.showDifficulty(title);
    }

    private laidOutAsShown(title: ShopTitle): boolean {
        const tree = this.world.resources.tryGet(UiTreeIndex);
        return tree !== undefined && (tree.indexOf(title.continueButton) !== NOT_IN_TREE) === this._continueShown;
    }

    private askToGiveUp(title: ShopTitle, asks: boolean): void {
        if (this._asksToGiveUp === asks) return;
        this._asksToGiveUp = asks;
        this._giveUpGuardMs = asks ? this.world.resources.get(ShopConfig).repeatGuardMs : NO_GUARD;
        showUiText(this.world, title.newShopButton, asks ? GIVE_UP_LABEL : NEW_SHOP_LABEL);
    }

    private activate(action: ShopMenuAction, title: ShopTitle): void {
        if (action === ShopMenuAction.NewShop && this._continueShown && !this._asksToGiveUp) {
            this.askToGiveUp(title, ASKS);
            return;
        }
        if (this._giveUpGuardMs > NO_GUARD && action === ShopMenuAction.NewShop) return;
        this.askToGiveUp(title, SETTLED);
        switch (action) {
            case ShopMenuAction.Continue:
                shopRunRequestsOf(this.world).opening = ShopOpening.Continue;
                return;
            case ShopMenuAction.NewShop:
                shopRunRequestsOf(this.world).opening = ShopOpening.NewShop;
                return;
            case ShopMenuAction.HowToPlay:
                shopRunRequestsOf(this.world).page = ShopPage.HowToPlay;
                return;
            case ShopMenuAction.Goals:
                shopRunRequestsOf(this.world).page = ShopPage.Goals;
                return;
            case ShopMenuAction.Settings:
                shopRunRequestsOf(this.world).page = ShopPage.Settings;
                return;
            case ShopMenuAction.Quit:
                quitWhereOffered(this.world);
                return;
            case ShopMenuAction.PreviousDifficulty:
                this.stepDifficulty(title, PREVIOUS_DIFFICULTY);
                return;
            case ShopMenuAction.NextDifficulty:
                this.stepDifficulty(title, NEXT_DIFFICULTY);
                return;
        }
    }

    private backOut(title: ShopTitle): void {
        if (!quittingOffered(this.world)) {
            this.askToGiveUp(title, SETTLED);
            return;
        }
        const focus = this.world.resources.getOrCreate(UiFocus);
        if (focus.focused === title.quitButton) this.world.requestQuit();
        else if (this.entityManager.exists(title.quitButton)) focus.focus(title.quitButton);
    }
}
