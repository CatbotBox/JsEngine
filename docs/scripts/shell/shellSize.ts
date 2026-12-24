import type {Entity, World} from "@jsengine/engine/core";
import {UiLayout, UiOffset, UiRect, UiSize} from "@jsengine/engine/ui";
import type {ReaderShell} from "./components";
import type {ShellArea, ShellSize} from "./shellLayout";

export function shellSizeOf(world: World, shell: Readonly<ReaderShell>): ShellSize | undefined {
    const rect = world.entityManager.getComponent<UiRect>(shell.screen, UiRect);
    return rect === undefined || rect.width === 0 || rect.height === 0 ? undefined : {columns: rect.width, rows: rect.height};
}

export function placeAt(world: World, entity: Entity, {x, y, width, height}: ShellArea): void {
    const offset = world.entityManager.getComponent<UiOffset>(entity, UiOffset)!, size = world.entityManager.getComponent<UiSize>(entity, UiSize)!;
    if (offset.x !== x) offset.x = x;
    if (offset.y !== y) offset.y = y;
    resize(size, width, height);
}

export function resizeNode(world: World, entity: Entity, width: number, height: number): void {
    resize(world.entityManager.getComponent<UiSize>(entity, UiSize)!, width, height);
}

export function padNode(world: World, entity: Entity, padding: Partial<Pick<UiLayout, "paddingLeft" | "paddingTop" | "paddingRight" | "paddingBottom">>): void {
    const layout = world.entityManager.getComponent<UiLayout>(entity, UiLayout)!;
    for (const side of Object.keys(padding) as (keyof typeof padding)[]) if (layout[side] !== padding[side]) layout[side] = padding[side]!;
}

export function setShown(world: World, entity: Entity, shown: boolean): void {
    if (world.entityManager.isEnabled(entity) !== shown) world.entityManager.setEnabledState(entity, shown);
}

function resize(size: UiSize, width: number, height: number): void {
    if (size.width !== width) size.width = width;
    if (size.height !== height) size.height = height;
}
