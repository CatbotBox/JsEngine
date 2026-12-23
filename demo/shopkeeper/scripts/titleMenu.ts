import {INCLUDING_DISABLED} from "@jsengine/engine/core";
import {quittingOffered, quitWhereOffered} from "@jsengine/engine/hostWindow";
import {Input} from "@jsengine/engine/input";
import {showUiNode, writeUiText} from "@jsengine/engine/ui";
import {GameMenu} from "@jsengine/engine/ui/gameMenu";
import {ShopMenuAction, ShopMenuButton, ShopTitle} from "./components";
import {cycledDifficulty, difficultyAt} from "./runOptions";
import {ShopOpening, ShopPage, shopRunRequestsOf} from "./runRequests";
import {emptyShopRecordBook} from "./shopRecords";
import type {ShopRecordBook} from "./shopRecords";
import {bestDaysIn, daysText, NO_RECORD} from "./shopRules";
import {applySavedRunOptions, loadShopRecords, savedShopDifficulty, saveRunOptions} from "./shopSave";
import {ShopSystem} from "./shopSystem";
import {clickedArrowStep, sideStepsOf} from "./stepArrows";
import {ShopConfig, ShopRunOptions, ShopState} from "../generated/config";
import type {Difficulty} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const TITLE_ROWS = {title: ShopTitle};
const SAME_DIFFICULTY = 0;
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
    private readonly _menu = new GameMenu(this, ShopMenuButton);
    private _actions!: ProjectInputActions;
    private _records: ShopRecordBook = emptyShopRecordBook();
    private _shopIsSaved = false;
    private _pageOpened = false;
    private _asksToGiveUp = false;
    private _giveUpGuardMs = NO_GUARD;

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireResourceForUpdate(ShopState);
        this.requireResourceForUpdate(ShopRunOptions);
        this._actions = projectInputActionsOf(this.world);
        applySavedRunOptions(this.world);
    }

    onUpdate(): void {
        const title = this._titles.tryGetSingleton(TITLE_ROWS, INCLUDING_DISABLED)?.title;
        if (title === undefined) return;
        if (shopRunRequestsOf(this.world).page !== ShopPage.None) {
            this._pageOpened = true;
            return;
        }
        if (this._pageOpened) this.showRecordsAgain(title);
        if (title.menu !== this._menu.root) this.show(title);
        this._giveUpGuardMs = Math.max(NO_GUARD, this._giveUpGuardMs - this.world.time.deltaTimeMs);
        if (this.world.resources.get(Input).actionPressed(this._actions.menuBack)) {
            this.backOut();
            return;
        }
        const action = this._menu.run(), steps = sideStepsOf(this.world, this._actions) + clickedArrowStep(this.world);
        if (steps !== SAME_DIFFICULTY) this.stepDifficulty(title, steps);
        if (steps !== SAME_DIFFICULTY || this._menu.focusedAction() !== ShopMenuAction.NewShop) this.askToGiveUp(SETTLED);
        if (action !== undefined) this.choose(action);
    }

    private show(title: ShopTitle): void {
        const savedDifficulty = savedShopDifficulty(this.world), menu = this._menu;
        this._shopIsSaved = savedDifficulty !== undefined;
        this._asksToGiveUp = false;
        this._records = loadShopRecords(this.world);
        this.showDifficulty(title);
        menu.adopt(title.menu);
        menu.focus(this._shopIsSaved ? ShopMenuAction.Continue : ShopMenuAction.NewShop);
        showUiNode(this.world, menu.buttonOf(ShopMenuAction.Continue), this._shopIsSaved);
        if (savedDifficulty !== undefined) writeUiText(this.world, menu.buttonOf(ShopMenuAction.Continue), `Continue (${difficultyAt(this.world.resources.get(ShopConfig), savedDifficulty).name})`);
    }

    private showRecordsAgain(title: ShopTitle): void {
        this._pageOpened = false;
        this._records = loadShopRecords(this.world);
        this.showDifficulty(title);
    }

    private showDifficulty(title: ShopTitle): void {
        const difficulty = difficultyAt(this.world.resources.get(ShopConfig), this.world.resources.get(ShopRunOptions).difficulty);
        const bestDays = bestDaysIn(this._records, difficulty);
        writeUiText(this.world, title.difficulty, difficulty.name);
        writeUiText(this.world, title.difficultyTerms, termsOf(difficulty));
        writeUiText(this.world, title.record, bestDays === NO_RECORD ? NO_RECORD_TEXT : `Best: the deed in ${daysText(bestDays)}`);
    }

    private stepDifficulty(title: ShopTitle, steps: number): void {
        const options = this.world.resources.get(ShopRunOptions);
        options.difficulty = cycledDifficulty(this.world.resources.get(ShopConfig), options.difficulty, steps);
        saveRunOptions(this.world);
        this.showDifficulty(title);
    }

    private askToGiveUp(asks: boolean): void {
        if (this._asksToGiveUp === asks) return;
        this._asksToGiveUp = asks;
        this._giveUpGuardMs = asks ? this.world.resources.get(ShopConfig).repeatGuardMs : NO_GUARD;
        writeUiText(this.world, this._menu.buttonOf(ShopMenuAction.NewShop), asks ? GIVE_UP_LABEL : NEW_SHOP_LABEL);
    }

    private choose(action: ShopMenuAction): void {
        const requests = shopRunRequestsOf(this.world);
        switch (action) {
            case ShopMenuAction.Continue:
                requests.opening = ShopOpening.Continue;
                return;
            case ShopMenuAction.NewShop:
                if (this._shopIsSaved && !this._asksToGiveUp) this.askToGiveUp(ASKS);
                else if (this._giveUpGuardMs === NO_GUARD) requests.opening = ShopOpening.NewShop;
                return;
            case ShopMenuAction.HowToPlay:
                requests.page = ShopPage.HowToPlay;
                return;
            case ShopMenuAction.Goals:
                requests.page = ShopPage.Goals;
                return;
            case ShopMenuAction.Settings:
                requests.page = ShopPage.Settings;
                return;
            case ShopMenuAction.Quit:
                quitWhereOffered(this.world);
                return;
        }
    }

    private backOut(): void {
        if (!quittingOffered(this.world)) this.askToGiveUp(SETTLED);
        else if (this._menu.focusedAction() === ShopMenuAction.Quit) this.world.requestQuit();
        else this._menu.focus(ShopMenuAction.Quit);
    }
}
