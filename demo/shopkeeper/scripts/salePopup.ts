import {Ease, TweenEnd, TweenUiOffset} from "@jsengine/engine/animation";
import {commandBufferOf} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {Vec2} from "@jsengine/engine/math";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {UiOffset, UiText} from "@jsengine/engine/ui";
import {CONFIG_FILE} from "./configFile";
import {flySprite} from "./effects";
import {ShopConfig} from "../generated/config";

const SALE_POPUP_PREFAB_FIELD = "salePopupPrefab";
const NONE = 0;

export function isGreatSale(config: ShopConfig, item: number, priceGold: number): boolean {
    return priceGold >= (config.items[item]?.price ?? NONE) * config.salePopup.greatPriceFactor;
}

function popUp(world: World, text: string, durationMs: number): UiText {
    const {salePopup, salePopupPrefab} = world.resources.get(ShopConfig), commandBuffer = commandBufferOf(world);
    const spawned = world.resources.get(PrefabSpawner).spawn(commandBuffer, requirePrefab(salePopupPrefab, SALE_POPUP_PREFAB_FIELD, CONFIG_FILE));
    const label = spawned.rootComponent(UiText), start = spawned.rootComponent(UiOffset);
    label.text = text;
    TweenUiOffset.start(commandBuffer, spawned.root, Vec2.alloc(start.x, start.y - salePopup.riseUnits), durationMs, {ease: Ease.QuadOut, onComplete: TweenEnd.DestroyEntity});
    return label;
}

export function showSalePopup(world: World, priceGold: number): void {
    popUp(world, `+${priceGold}g`, world.resources.get(ShopConfig).salePopup.durationMs);
}

export function showGreatSalePopup(world: World, priceGold: number): void {
    const {salePopup, effects} = world.resources.get(ShopConfig), {image, count, flyMs, gapMs, counter, purse} = effects.coins;
    popUp(world, `Great sale! +${priceGold}g`, salePopup.greatDurationMs).foreground = salePopup.greatForeground;
    for (let coin = 0; coin < count; coin++) flySprite(world, {image, from: counter, to: purse, flyMs, ease: Ease.QuadIn, delayMs: coin * gapMs});
}
