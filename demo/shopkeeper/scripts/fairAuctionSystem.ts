import {Ease, TweenUiOffset} from "@jsengine/engine/animation";
import {commandBufferOf, ENTITIES_INCLUDING_DISABLED, INCLUDING_DISABLED} from "@jsengine/engine/core";
import type {System, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import type {InputEvent} from "@jsengine/engine/input";
import {Vec2} from "@jsengine/engine/math";
import {requirePrefab} from "@jsengine/engine/scene";
import {formatHudText, showUiNode, writeUiText} from "@jsengine/engine/ui";
import {GameMenu, MenuAxis} from "@jsengine/engine/ui/gameMenu";
import {ShopAuctionBid, ShopAuctionPage, ShopDaySummary, ShopHintKind, ShopHintText, ShopMenuButton} from "./components";
import {CONFIG_FILE} from "./configFile";
import {ShopCustomerSystem} from "./customerSystem";
import {settleAuction} from "./fairAuction";
import {goodsTally} from "./goods";
import {showLotPictures} from "./lotPictures";
import {ShopActionSystem} from "./shopActionSystem";
import {playShopSound} from "./shopSounds";
import {ShopSystem} from "./shopSystem";
import {isGreatSale} from "./salePopup";
import {auctionResultOf, bidderOf, fairCrowdOn} from "./townFair";
import {ShopConfig, ShopPeople, ShopPhase, ShopState} from "../generated/resources";
import type {FairCrowd, FairLot} from "../generated/resources";

const PREFAB_FIELD = "ShopConfig.auctionPrefab";
const PANELS = {panel: ShopAuctionPage};
const BIDS = {read: {bid: ShopAuctionBid}};
const NONE = 0;
const ONE = 1;
const NO_TEXT = "";

function isPress(event: InputEvent): boolean {
    return event.type === "keyDown" && !event.repeat || event.type === "pointerDown" || event.type === "gamepadButton" && event.pressed;
}

export class ShopFairAuctionSystem extends ShopSystem {
    private readonly _menu = new GameMenu(this, ShopMenuButton, MenuAxis.None);
    private readonly _panels = this.createEntityQuery([ShopAuctionPage]);
    private readonly _bids = this.createEntityQuery([ShopAuctionBid]);
    private readonly _summaries = this.createEntityQuery([ShopDaySummary]);
    private _biddingMs = NONE;
    private _resultMs = NONE;
    private _shownBids = NONE;
    private _isDecided = false;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), ShopCustomerSystem, ShopActionSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireResourceForUpdate(ShopPeople);
        this.requireResourceForUpdate(ShopState);
    }

    onUpdate(): void {
        const state = this.world.resources.get(ShopState), people = this.world.resources.get(ShopPeople), {lot} = state.fair, crowd = fairCrowdOn(people, state, state.day);
        if (state.phase !== ShopPhase.Auction || lot === undefined || crowd === undefined) {
            if (this._menu.isOpen && (this._summaries.hasEntity() || state.phase === ShopPhase.Title)) this._menu.leave();
            return;
        }
        if (!this._menu.isOpen) {
            this.open();
            return;
        }
        const panel = this._panels.tryGetSingleton(PANELS, INCLUDING_DISABLED)?.panel;
        if (panel !== undefined) this.run(panel, lot, crowd);
    }

    private open(): void {
        this._menu.open(requirePrefab(this.world.resources.get(ShopConfig).auctionPrefab, PREFAB_FIELD, CONFIG_FILE));
        this._biddingMs = NONE;
        this._resultMs = NONE;
        this._shownBids = NONE;
        this._isDecided = false;
    }

    private run(panel: Readonly<ShopAuctionPage>, lot: Readonly<FairLot>, crowd: FairCrowd): void {
        const {auction} = this.world.resources.get(ShopPeople).fair, deltaMs = this.world.time.deltaTimeMs, pressed = this.world.resources.get(Input).events.some(isPress);
        if (this._isDecided) {
            this._resultMs += deltaMs;
            if (this._resultMs >= auction.resultMs || pressed && this._resultMs >= auction.pressGuardMs) settleAuction(this.world);
            return;
        }
        this._biddingMs += deltaMs;
        const skips = pressed && this._biddingMs >= auction.pressGuardMs, msPerBid = auction.bidsMs / (lot.bids.length + ONE), called = skips ? lot.bids.length : Math.min(lot.bids.length, Math.floor(this._biddingMs / msPerBid));
        this.showLot(panel, lot, crowd);
        if (called > this._shownBids) this.callBids(lot, crowd, called, skips);
        if (skips || this._biddingMs >= auction.bidsMs) this.decide(panel, lot);
    }

    private showLot(panel: Readonly<ShopAuctionPage>, lot: Readonly<FairLot>, crowd: FairCrowd): void {
        const {auction} = this.world.resources.get(ShopPeople).fair;
        writeUiText(this.world, panel.title, auction.title);
        writeUiText(this.world, panel.goods, goodsTally(this.world.resources.get(ShopConfig), [lot]));
        writeUiText(this.world, panel.lowest, formatHudText(auction.lowestPrice, {crowd: crowd.name, gold: lot.lowestGold}));
        writeUiText(this.world, panel.result, NO_TEXT);
        showLotPictures(this.world, this._menu.entities, lot);
    }

    private callBids(lot: Readonly<FairLot>, crowd: FairCrowd, called: number, skipped: boolean): void {
        const people = this.world.resources.get(ShopPeople), {bid: goldText, bidForeground, lastBidForeground, slideMs, slideUnits} = people.fair.auction, buffer = commandBufferOf(this.world);
        this._bids.stream(BIDS, ENTITIES_INCLUDING_DISABLED).forEach(({entity, bid: {slot, bidder, gold}}) => {
            if (slot >= called) return;
            const foreground = slot === called - ONE ? lastBidForeground : bidForeground;
            writeUiText(this.world, bidder, bidderOf(people, crowd, lot, slot), foreground);
            writeUiText(this.world, gold, formatHudText(goldText, {gold: lot.bids[slot]}), foreground);
            showUiNode(this.world, entity, true);
            if (slot >= this._shownBids && !skipped) TweenUiOffset.start(buffer, entity, Vec2.alloc(NONE, NONE), slideMs, {ease: Ease.QuadOut, from: Vec2.alloc(-slideUnits, NONE)});
        });
        this._shownBids = called;
        if (!skipped) playShopSound(this.world, this.world.resources.get(ShopConfig).sounds.bid);
    }

    private decide(panel: Readonly<ShopAuctionPage>, lot: Readonly<FairLot>): void {
        const config = this.world.resources.get(ShopConfig), {auction} = this.world.resources.get(ShopPeople).fair, {sold, gold} = auctionResultOf(lot), hint = this.entityManager.getComponent<ShopHintText>(panel.hint, ShopHintText);
        this._isDecided = true;
        writeUiText(this.world, panel.result, formatHudText(sold ? auction.sold : auction.cameBack, {gold}), sold ? auction.soldForeground : auction.cameBackForeground);
        if (hint !== undefined) hint.hint = ShopHintKind.AuctionResult;
        playShopSound(this.world, !sold ? config.sounds.lotCameBack : isGreatSale(config, [lot], gold) ? config.sounds.greatSale : config.sounds.sale);
    }
}
