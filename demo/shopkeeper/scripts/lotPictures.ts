import type {Entity, World} from "@jsengine/engine/core";
import {showUiNode, UiImage} from "@jsengine/engine/ui";
import {ShopLotPicture} from "./components";
import {ShopConfig} from "../generated/config";
import type {GoodsCount} from "../generated/config";

export function showLotPictures(world: World, pageEntities: readonly Entity[], {item, count}: Readonly<Pick<GoodsCount, "item" | "count">>): void {
    const sprite = world.resources.get(ShopConfig).items[item]?.picture;
    for (const entity of pageEntities) {
        const slot = world.entityManager.getComponent<ShopLotPicture>(entity, ShopLotPicture)?.slot, image = world.entityManager.getComponent<UiImage>(entity, UiImage);
        if (slot === undefined || image === undefined) continue;
        showUiNode(world, entity, slot < count);
        if (image.image !== sprite) image.image = sprite;
    }
}
