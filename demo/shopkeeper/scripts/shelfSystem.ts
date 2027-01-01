import {Ease, TweenPosition} from "@jsengine/engine/animation";
import {commandBufferOf, ENTITIES_INCLUDING_DISABLED, NULL_ENTITY, Unchanged} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {MS_PER_SECOND, Vec3} from "@jsengine/engine/math";
import {Sprite} from "@jsengine/engine/rendering/2d";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {Customer, CustomerMood, ShelfItem, ShopUi, ShopUpgradeDecor} from "./components";
import {ShopCustomerSystem} from "./customerSystem";
import {flySprite} from "./effects";
import {countOf, stockOf} from "./goods";
import {ShopActionSystem} from "./shopActionSystem";
import {ShopSystem} from "./shopSystem";
import {isUpgradeInUse} from "./shopUpgrades";
import {ShopConfig, ShopPhase, ShopState} from "../generated/resources";
import type {UnitsOffset} from "../generated/resources";

const SHOP_UI = {shopUi: ShopUi};
const SHELF_ITEMS = {read: {shelfItem: ShelfItem, position: LocalPosition}, write: {sprite: Sprite}};
const DECOR = {read: {decor: ShopUpgradeDecor, position: LocalPosition}, write: {sprite: Sprite}};
const CUSTOMERS = {read: {customer: Customer, position: LocalPosition}};
const SHUT_PHASES: readonly ShopPhase[] = [ShopPhase.DayOver, ShopPhase.Morning];
const SHOWN = 1;
const HIDDEN = 0;
const NONE = 0;

interface RestingPlace {
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

export class ShopShelfSystem extends ShopSystem {
    private readonly _shopUi = this.createEntityQuery([ShopUi]);
    private readonly _shelfItems = this.createEntityQuery([ShelfItem, Sprite, LocalPosition]);
    private readonly _decor = this.createEntityQuery([ShopUpgradeDecor, Sprite, LocalPosition]);
    private readonly _customers = this.createEntityQuery([Customer, LocalPosition]);
    private readonly _restingPlaces = new Map<Entity, RestingPlace>();
    private _shownShop: Entity = NULL_ENTITY;
    private _phase: ShopPhase = ShopPhase.Title;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), ShopActionSystem, ShopCustomerSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireResourceForUpdate(ShopState);
    }

    onUpdate(): void {
        const state = this.world.resources.get(ShopState), shop = this._shopUi.tryGetSingleton(SHOP_UI, ENTITIES_INCLUDING_DISABLED)?.entity ?? NULL_ENTITY;
        const opening = shop !== this._shownShop || this._phase === ShopPhase.Title;
        if (shop !== this._shownShop) this._restingPlaces.clear();
        this._shownShop = shop;
        this._phase = state.phase;
        this.fillShelves(state, opening);
        this.showDecor(state, opening);
    }

    private fillShelves(state: ShopState, opening: boolean): void {
        const {restockDropUnits, restockDropMs} = this.world.resources.get(ShopConfig).effects;
        this._shelfItems.stream(SHELF_ITEMS, ENTITIES_INCLUDING_DISABLED).consume(({entity, shelfItem, position, sprite}) => {
            const place = this.restingPlaceOf(entity, position), opacity = shelfItem.slot < stockOf(state, shelfItem.item) ? SHOWN : HIDDEN;
            if (sprite.opacity === opacity) return Unchanged;
            sprite.opacity = opacity;
            if (opening) return undefined;
            if (opacity === SHOWN) this.drop(entity, place, restockDropUnits, restockDropMs, Ease.QuadIn);
            else this.handToBuyer(shelfItem.item, sprite.image, place);
            return undefined;
        });
    }

    private showDecor(state: ShopState, opening: boolean): void {
        const config = this.world.resources.get(ShopConfig), {decorDropUnits, decorDropMs} = config.effects;
        this._decor.stream(DECOR, ENTITIES_INCLUDING_DISABLED).consume(({entity, decor, position, sprite}) => {
            const place = this.restingPlaceOf(entity, position), opacity = isUpgradeInUse(config, state, decor.upgrade) ? SHOWN : HIDDEN;
            const waitsForMorning = !opening && opacity === SHOWN && SHUT_PHASES.includes(state.phase);
            if (sprite.opacity === opacity || waitsForMorning) return Unchanged;
            sprite.opacity = opacity;
            if (!opening && opacity === SHOWN) this.drop(entity, place, decorDropUnits, decorDropMs, Ease.BounceOut);
            return undefined;
        });
    }

    private restingPlaceOf(entity: Entity, {x, y, z}: RestingPlace): RestingPlace {
        const known = this._restingPlaces.get(entity);
        if (known !== undefined) return known;
        const place = {x, y, z};
        this._restingPlaces.set(entity, place);
        return place;
    }

    private drop(entity: Entity, {x, y, z}: RestingPlace, heightUnits: number, durationMs: number, ease: Ease): void {
        TweenPosition.start(commandBufferOf(this.world), entity, Vec3.alloc(x, y, z), durationMs, {ease, from: Vec3.alloc(x, y - heightUnits, z)});
    }

    private handToBuyer(item: number, image: SpriteImage | undefined, from: UnitsOffset): void {
        const {walkUnitsPerSecond, effects: {soldFlyMs}} = this.world.resources.get(ShopConfig), goods = this.world.resources.get(ShopState).customer?.visit.goods ?? [];
        this._customers.stream(CUSTOMERS, ENTITIES_INCLUDING_DISABLED).consume(({customer, position}) => {
            if (customer.mood !== CustomerMood.Happy || countOf(goods, item) === NONE) return;
            const walkedUnits = walkUnitsPerSecond * soldFlyMs / MS_PER_SECOND;
            flySprite(this.world, {image, from, to: {x: position.x - walkedUnits, y: position.y}, flyMs: soldFlyMs, ease: Ease.QuadInOut});
        });
    }
}
