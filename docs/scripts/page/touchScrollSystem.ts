import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input, PointerKind} from "@jsengine/engine/input";
import {UiRect, UiScroll, UiTreeIndex} from "@jsengine/engine/ui";
import {ReaderSystem} from "../shell/readerSystem";
import {HoldsTouch} from "../stage/components";
import {scrollOf, scrollTo} from "./pagePosition";
import {TouchScroll} from "./touchScroll";

export class ReaderTouchScrollSystem extends ReaderSystem {
    onUpdate(): void {
        const {world} = this, touch = world.resources.getOrCreate(TouchScroll), scale = world.resources.tryGet(UiTreeIndex)?.rootScales[0] ?? 1;
        if (!touch.isTouching) touch.isDragging = false;
        for (const event of world.resources.get(Input).events) {
            if (event.type === "wheel" || event.type === "keyDown") touch.stop();
            if (event.type === "pointerDown" && event.pointerKind === PointerKind.Touch) {
                touch.press(this.scrollerAt(event.x / scale, event.y / scale), event.y / scale);
                touch.isTouching = true;
            } else if (event.type === "pointerMove" && touch.isTouching) {
                if (touch.scroller !== NULL_ENTITY) touch.move(event.y / scale);
            } else if (event.type === "pointerUp") {
                touch.isTouching = false;
            }
        }
        const {deltaTimeMs} = world.time;
        const rows = touch.takeMovedRows(deltaTimeMs) + (touch.isTouching ? 0 : touch.isCoasting ? touch.coast(deltaTimeMs) : 0);
        const scroll = scrollOf(world, touch.scroller);
        if (scroll === undefined || rows === 0) return;
        const wanted = scroll.scrollY + rows;
        if (scrollTo(world, touch.scroller, wanted) !== wanted && !touch.isTouching) touch.stop();
    }

    private scrollerAt(x: number, y: number): Entity {
        const tree = this.world.resources.tryGet(UiTreeIndex), {entityManager} = this;
        let found: Entity = NULL_ENTITY;
        if (tree === undefined) return found;
        for (let node = 0; node < tree.count; node++) {
            const entity = tree.entities[node];
            const isScroller = entityManager.hasComponent(entity, UiScroll), isHeld = entityManager.hasComponent(entity, HoldsTouch);
            if (!isScroller && !isHeld) continue;
            const rect = entityManager.getComponent<UiRect>(entity, UiRect)!;
            const isInside = x >= Math.max(rect.x, rect.clipLeft) && x < Math.min(rect.x + rect.width, rect.clipRight) && y >= Math.max(rect.y, rect.clipTop) && y < Math.min(rect.y + rect.height, rect.clipBottom);
            if (isInside) found = isHeld ? NULL_ENTITY : entity;
        }
        return found;
    }
}
