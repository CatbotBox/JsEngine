import type {Component, Entity, World} from "@jsengine/engine/core";
import type {TextColor} from "@jsengine/engine/rendering";
import {UiRect, UiSize} from "@jsengine/engine/ui";
import {NO_TEXT, textOf} from "./dialogTree";
import {fillWidth, widgetOf} from "./inspectorDrawer";

const NOT_LAID_OUT_UNITS = 0;

export function wrappedMessageParts(foreground: TextColor): readonly Component[] {
    return [Object.assign(textOf(NO_TEXT, foreground), {wrap: "word"}), fillWidth()];
}

export function wrapMessageToColumn(world: World, message: Entity, column: Entity): void {
    const width = widgetOf(world, column, UiRect)?.width ?? NOT_LAID_OUT_UNITS, size = widgetOf(world, message, UiSize);
    if (size === undefined || width === NOT_LAID_OUT_UNITS || width === size.width) return;
    Object.assign(size, {widthMode: "fixed", width});
}
