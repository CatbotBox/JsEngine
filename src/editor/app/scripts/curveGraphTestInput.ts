import type {Entity} from "@jsengine/engine/core";
import {NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import {UiRect} from "@jsengine/engine/ui";
import {curveKeyPoint, curveValueRange, UiCurveGraph} from "@jsengine/engine/ui/curve";
import type {AppUiTestWorld} from "./appUiTestWorld";

const DRAG_STEPS = 3;

export async function dragCurveKey(app: AppUiTestWorld, graph: Entity, key: number, columns: number, rows: number): Promise<void> {
    const rect = app.component(graph, UiRect), keys = app.component(graph, UiCurveGraph).curve!.keys;
    const point = curveKeyPoint({widthUnits: rect.width, heightUnits: rect.height, valueRange: curveValueRange(keys)}, keys[key]);
    const place = (step: number) => ({x: Math.floor(rect.x + point.x + columns * step / DRAG_STEPS), y: Math.floor(rect.y + point.y + rows * step / DRAG_STEPS), ...NO_MODIFIERS});
    await app.frame({type: "pointerMove", ...place(0)}, {type: "pointerDown", button: PointerButton.Left, ...place(0)});
    for (let step = 1; step <= DRAG_STEPS; step++) await app.frame({type: "pointerMove", ...place(step)});
    await app.frame({type: "pointerUp", button: PointerButton.Left, ...place(DRAG_STEPS)});
}
