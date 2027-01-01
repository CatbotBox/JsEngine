import {Ease, TweenEnd, TweenUiOffset} from "@jsengine/engine/animation";
import {commandBufferOf} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {Vec2} from "@jsengine/engine/math";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {UiOffset, UiText} from "@jsengine/engine/ui";
import {ShopSalePopup} from "./components";
import {CONFIG_FILE} from "./configFile";
import {flySprite, puffAt, Puff} from "./effects";
import {listPriceOf} from "./goods";
import {ShopConfig} from "../generated/resources";
import type {GoodsCount} from "../generated/resources";

const SALE_POPUP_PREFAB_FIELD = "salePopupPrefab";
const PLAIN_SALE = false;
const GREAT_SALE = true;

export function isGreatSale(config: ShopConfig, goods: readonly GoodsCount[], priceGold: number): boolean {
    return priceGold >= listPriceOf(config, goods) * config.salePopup.greatPriceFactor;
}

function popUp(world: World, text: string, durationMs: number, great: boolean): UiText {
    const {salePopup, salePopupPrefab} = world.resources.get(ShopConfig), commandBuffer = commandBufferOf(world);
    const spawned = world.resources.get(PrefabSpawner).spawn(commandBuffer, requirePrefab(salePopupPrefab, SALE_POPUP_PREFAB_FIELD, CONFIG_FILE));
    const label = spawned.rootComponent(UiText), start = spawned.rootComponent(UiOffset);
    label.text = text;
    spawned.rootComponent(ShopSalePopup).great = great;
    TweenUiOffset.start(commandBuffer, spawned.root, Vec2.alloc(start.x, start.y - salePopup.riseUnits), durationMs, {ease: Ease.QuadOut, onComplete: TweenEnd.DestroyEntity});
    return label;
}

export function showSalePopup(world: World, priceGold: number): void {
    popUp(world, `+${priceGold}g`, world.resources.get(ShopConfig).salePopup.durationMs, PLAIN_SALE);
}

export function showGreatSalePopup(world: World, priceGold: number): void {
    const {salePopup, effects} = world.resources.get(ShopConfig), {image, count, flyMs, gapMs, counter, purse} = effects.coins;
    popUp(world, `Great sale! +${priceGold}g`, salePopup.greatDurationMs, GREAT_SALE).foreground = salePopup.greatForeground;
    for (let coin = 0; coin < count; coin++) flySprite(world, {image, from: counter, to: purse, flyMs, ease: Ease.QuadIn, delayMs: coin * gapMs});
    for (const place of effects.puffs.sparkles) puffAt(world, Puff.Sparkle, place);
}
