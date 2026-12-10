import {Ease, TweenEnd, TweenUiOffset} from "@jsengine/engine/animation";
import {commandBufferOf} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {Vec2} from "@jsengine/engine/math";
import {PrefabSpawner} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {UiOffset, UiText} from "@jsengine/engine/ui";
import {ShopConfig} from "../generated/config";

const SALE_POPUP_EASE = Ease.QuadOut;

export function showSalePopup(world: World, prefab: PrefabAsset, text: string): void {
    const popup = world.resources.get(ShopConfig).salePopup;
    const commandBuffer = commandBufferOf(world);
    const spawned = world.resources.get(PrefabSpawner).spawn(commandBuffer, prefab);
    spawned.rootComponent(UiText).text = text;
    const start = spawned.rootComponent(UiOffset);
    const risen = Vec2.alloc(start.x, start.y - popup.riseUnits);
    TweenUiOffset.start(commandBuffer, spawned.root, risen, popup.durationMs, {ease: SALE_POPUP_EASE, onComplete: TweenEnd.DestroyEntity});
}
