import type {Entity, World} from "@jsengine/engine/core";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {Parent} from "@jsengine/engine/translation";
import {UiImage, UiText} from "@jsengine/engine/ui";

export function isPlateBeside(world: World, host: Entity): boolean {
    const entities = world.entityManager;
    return entities.hasComponent(host, UiText) || !entities.hasComponent(host, Parent);
}

export function paintPlate(world: World, plate: Entity, image: SpriteImage | undefined): boolean {
    const shown = world.entityManager.exists(plate) ? world.entityManager.getComponent<UiImage>(plate, UiImage) : undefined;
    if (shown === undefined || shown.image === image) return false;
    shown.image = image;
    return true;
}
