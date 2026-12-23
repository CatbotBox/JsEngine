import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input, PointerKind} from "@jsengine/engine/input";
import {UiRect, UiScroll, UiTreeIndex} from "@jsengine/engine/ui";
import {ReaderSystem} from "../shell/readerSystem";
import {HoldsSideways} from "./holdsSideways";
import {scrollOf, scrollTo} from "./pagePosition";
import {NOWHERE, TouchScroll} from "./touchScroll";
import type {TouchedPlace} from "./touchScroll";

function isInside({x: left, y: top, width, height, clipLeft, clipTop, clipRight, clipBottom}: Readonly<UiRect>, x: number, y: number): boolean {
    return x >= Math.max(left, clipLeft) && x < Math.min(left + width, clipRight) && y >= Math.max(top, clipTop) && y < Math.min(top + height, clipBottom);
}

export class ReaderTouchScrollSystem extends ReaderSystem {
    onUpdate(): void {
        const {world} = this, touch = world.resources.getOrCreate(TouchScroll), scale = world.resources.tryGet(UiTreeIndex)?.rootScales[0] ?? 1;
        if (!touch.isTouching) touch.forgetTurn();
        for (const event of world.resources.get(Input).events) {
            if (event.type === "wheel" || event.type === "keyDown") touch.stop();
            if (event.type === "pointerDown") touch.wasPressedByTouch = event.pointerKind === PointerKind.Touch;
            if (event.type === "pointerDown" && event.pointerKind === PointerKind.Touch) {
                const x = event.x / scale, y = event.y / scale;
                touch.press(this.placeAt(x, y), x, y);
            } else if (event.type === "pointerMove" && touch.isTouching) {
                touch.move(event.x / scale, event.y / scale);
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

    private placeAt(x: number, y: number): TouchedPlace {
        const tree = this.world.resources.tryGet(UiTreeIndex), {entityManager} = this;
        if (tree === undefined) return NOWHERE;
        let scroller: Entity = NULL_ENTITY, holdsSideways = false;
        for (let node = 0; node < tree.count; node++) {
            const entity = tree.entities[node], isScroller = entityManager.hasComponent(entity, UiScroll);
            if (!isScroller && !entityManager.hasComponent(entity, HoldsSideways)) continue;
            if (!isInside(entityManager.getComponent<UiRect>(entity, UiRect)!, x, y)) continue;
            holdsSideways = !isScroller;
            if (isScroller) scroller = entity;
        }
        return {scroller, holdsSideways};
    }
}
