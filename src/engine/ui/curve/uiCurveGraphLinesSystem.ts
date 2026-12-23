import {System} from "../../core";
import type {SystemCtor} from "../../core";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {UiInteractable} from "../input/uiInteractable";
import {UiLines} from "../lines/uiLines";
import {UiBox} from "../node/uiBox";
import {UiContentBox} from "../node/uiContentBox";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiLayout} from "../node/uiLayout";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import {UiRect} from "../node/uiRect";
import {curveValueRange} from "./curveGraphGeometry";
import {UiCurveGraph} from "./uiCurveGraph";
import {drawCurveGraph} from "./uiCurveGraphDrawing";
import {UiCurveGraphState} from "./uiCurveGraphState";

const SHOWN_GRAPHS = {read: {graph: UiCurveGraph, state: UiCurveGraphState, interactable: UiInteractable, rect: UiRect}, optional: {layout: UiLayout, box: UiBox}, write: {lines: UiLines}};

export class UiCurveGraphLinesSystem extends System {
    private readonly _graphs = this.createEntityQuery([UiCurveGraph, UiCurveGraphState, UiInteractable, UiRect, UiLines]);
    private readonly _changed = {filterLastUpdated: 0, structuralFilter: "additions" as const, filterBlackList: [UiLines]};
    private readonly _content = new UiContentBox();

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override derivesOnlyPresentation(): boolean {
        return true;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiDrawListSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._graphs);
    }

    onUpdate() {
        this._changed.filterLastUpdated = this.lastUpdateStamp;
        this._graphs.stream(SHOWN_GRAPHS, this._changed).consume(({graph, state, interactable, rect, layout, box, lines}) => {
            lines.clear();
            const curve = graph.curve, content = this._content.measure(rect.x, rect.y, rect.width, rect.height, layout, box);
            if (curve === undefined || !(content.width > 0) || !(content.height > 0)) return;
            const geometry = {widthUnits: content.width, heightUnits: content.height, valueRange: state.draggedRangeOrNone ?? curveValueRange(curve.keys)};
            drawCurveGraph(lines, graph, curve, geometry, state.selectedKey, interactable.disabled);
        });
    }
}
