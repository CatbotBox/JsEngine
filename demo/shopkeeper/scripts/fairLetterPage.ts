import {INCLUDING_DISABLED} from "@jsengine/engine/core";
import type {System, SystemCtor} from "@jsengine/engine/core";
import {requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {formatHudText, modalContaining, UiFocus, writeUiText} from "@jsengine/engine/ui";
import {ShopFairLetter} from "./components";
import {CONFIG_FILE} from "./configFile";
import {ShopPageSystem} from "./menuPage";
import {ShopPage, shopRunRequestsOf} from "./runRequests";
import {ShopActionSystem} from "./shopActionSystem";
import {crowdLineOf, isFairEve} from "./townFair";
import {ShopConfig, ShopPeople, ShopPhase, ShopState} from "../generated/resources";

const PREFAB_FIELD = "ShopConfig.fairLetterPrefab";
const PANELS = {panel: ShopFairLetter};
const LINE_BREAK = "\n";

export class ShopFairLetterSystem extends ShopPageSystem {
    private readonly _panels = this.createEntityQuery([ShopFairLetter]);
    private _isRead = false;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), ShopActionSystem];
    }

    protected override onCreate(): void {
        super.onCreate();
        this.requireResourceForUpdate(ShopPeople);
        this.requireResourceForUpdate(ShopState);
    }

    override onUpdate(): void {
        const {phase, day} = this.world.resources.get(ShopState), requests = shopRunRequestsOf(this.world);
        if (phase !== ShopPhase.DayOver || !isFairEve(this.world.resources.get(ShopPeople), day)) this._isRead = false;
        else if (!this._isRead && requests.page === ShopPage.None) requests.page = ShopPage.FairLetter;
        super.onUpdate();
    }

    protected page(): ShopPage {
        return ShopPage.FairLetter;
    }

    protected prefab({fairLetterPrefab}: ShopConfig): PrefabAsset {
        return requirePrefab(fairLetterPrefab, PREFAB_FIELD, CONFIG_FILE);
    }

    protected override canOpen(): boolean {
        const {focused} = this.world.resources.getOrCreate(UiFocus), evening = modalContaining(this.world, focused);
        return this.entityManager.exists(evening) && evening !== focused;
    }

    protected override opened(): void {
        this._isRead = true;
    }

    protected run(): void {
        const panel = this._panels.tryGetSingleton(PANELS, INCLUDING_DISABLED)?.panel;
        if (panel === undefined) return;
        const config = this.world.resources.get(ShopConfig), people = this.world.resources.get(ShopPeople), {order} = this.world.resources.get(ShopState).fair, {letter, crowds, firstDay} = people.fair;
        writeUiText(this.world, panel.title, letter.title);
        writeUiText(this.world, panel.text, formatHudText(letter.text, {days: order.length}));
        writeUiText(this.world, panel.days, order.map((_, index) => formatHudText(letter.day, {day: firstDay + index})).join(LINE_BREAK));
        writeUiText(this.world, panel.crowds, order.map(crowd => crowdLineOf(config, people, crowds[crowd])).join(LINE_BREAK));
    }
}
