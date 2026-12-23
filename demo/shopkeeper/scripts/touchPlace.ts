import type {TweenUiOffset} from "@jsengine/engine/animation";
import {Vec} from "@jsengine/engine/math";
import type {UiOffset} from "@jsengine/engine/ui";
import type {ShopTouchPlace} from "./components";

interface Place {
    readonly x: number;
    readonly y: number;
}

export function slideEndOrPlace({x, y}: Readonly<Place>, slideOrUndefined: TweenUiOffset | undefined): Place {
    return slideOrUndefined === undefined ? {x, y} : {x: Vec.x(slideOrUndefined.to), y: Vec.y(slideOrUndefined.to)};
}

export function swapPlaces(touch: ShopTouchPlace, offset: UiOffset, slideOrUndefined: TweenUiOffset | undefined): void {
    const left = slideEndOrPlace(offset, slideOrUndefined), columns = touch.x - left.x, rows = touch.y - left.y;
    offset.x += columns;
    offset.y += rows;
    if (slideOrUndefined !== undefined) {
        for (const point of [slideOrUndefined.from, slideOrUndefined.to]) {
            Vec.setX(point, Vec.x(point) + columns);
            Vec.setY(point, Vec.y(point) + rows);
        }
    }
    touch.x = left.x;
    touch.y = left.y;
}
