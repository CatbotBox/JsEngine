import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiScale, UiSize} from "@jsengine/engine/ui";
import {UiLines} from "@jsengine/engine/ui/lines";
import {UNZOOMED} from "../../model/blueprints";
import {EditorAppBlueprintInputSystem} from "./blueprintCanvasInput";
import {EditorAppBlueprintCanvas, EditorAppBlueprintNodes, EditorAppBlueprintOverlay} from "./blueprintComponents";
import {drawGrid, drawOverlay, drawWires} from "./blueprintLineDrawing";
import {nodeBoxesOf} from "./blueprintNodeBoxes";
import {EditorAppBlueprintViewSystem} from "./blueprintViewPanel";
import {EditorAppProject} from "./editorAppProject";
import {copyLines, sameLines} from "./sceneViewOverlay";

const CANVAS_COMPONENTS = {write: {lines: UiLines}};
const LAYER_COMPONENTS = {write: {lines: UiLines, scale: UiScale}};
const OVERLAY_COMPONENTS = {write: {lines: UiLines, size: UiSize, scale: UiScale}};

function shownLines(lines: UiLines, drawn: UiLines): boolean {
    if (sameLines(lines, drawn)) return false;
    copyLines(lines, drawn);
    return true;
}

function shownScale(scale: UiScale, layerScale: number): boolean {
    if (scale.scale === layerScale) return false;
    scale.scale = layerScale;
    return true;
}

export class EditorAppBlueprintLinesSystem extends System {
    private readonly _canvases = this.createEntityQuery([EditorAppBlueprintCanvas, UiLines]);
    private readonly _layers = this.createEntityQuery([EditorAppBlueprintNodes, UiLines, UiScale]);
    private readonly _overlays = this.createEntityQuery([EditorAppBlueprintOverlay, UiLines, UiSize, UiScale]);
    private readonly _canvasLines = new UiLines();
    private readonly _wireLines = new UiLines();
    private readonly _overlayLines = new UiLines();

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppBlueprintViewSystem, EditorAppBlueprintInputSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._canvases);
    }

    onUpdate(): void {
        const blueprints = this.world.resources.getOrCreate(EditorAppProject).blueprints;
        const canvas = blueprints.canvas(), look = blueprints.look, size = blueprints.placement.size;
        const layout = canvas?.editor.layout, layerScale = canvas === undefined ? UNZOOMED : blueprints.layerScaleOf(canvas.view);
        this._canvasLines.clear();
        this._wireLines.clear();
        this._overlayLines.clear();
        if (canvas !== undefined && layout !== undefined) {
            const view = blueprints.contentViewOf(canvas.view);
            const boxes = nodeBoxesOf(layout, view, look.placementStep), debug = blueprints.debug.shownOf(canvas.editor);
            drawGrid(this._canvasLines, canvas.view, size, look);
            drawWires(this._wireLines, layout, boxes, canvas, view, look, debug);
            drawOverlay(this._overlayLines, layout, boxes, canvas, view, look, debug);
        }
        this._canvases.stream(CANVAS_COMPONENTS).consume(({lines}) => shownLines(lines, this._canvasLines) ? undefined : Unchanged);
        this._layers.stream(LAYER_COMPONENTS).consume(({lines, scale}) => {
            const changed = shownLines(lines, this._wireLines);
            return shownScale(scale, layerScale) || changed ? undefined : Unchanged;
        });
        this._overlays.stream(OVERLAY_COMPONENTS).consume(({lines, size: overlaySize, scale}) => {
            let changed = shownScale(scale, layerScale);
            changed = shownLines(lines, this._overlayLines) || changed;
            if (overlaySize.width !== size.width || overlaySize.height !== size.height) {
                overlaySize.width = size.width;
                overlaySize.height = size.height;
                changed = true;
            }
            return changed ? undefined : Unchanged;
        });
    }
}
