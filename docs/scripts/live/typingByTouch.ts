import type {Entity, World} from "@jsengine/engine/core";
import {UiFocus} from "@jsengine/engine/ui";
import {TouchScroll} from "../page/touchScroll";
import type {ShownPage} from "../shell/reader";

export function numberTypedByTouch(world: World, {built: {keys}}: Pick<ShownPage, "built">): Entity | undefined {
    const {focused} = world.resources.getOrCreate(UiFocus), key = keys.get(focused);
    return key?.role.kind === "value" && key.takesSideways && world.resources.getOrCreate(TouchScroll).wasPressedByTouch ? focused : undefined;
}
