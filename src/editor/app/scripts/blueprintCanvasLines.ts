import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiSize} from "@jsengine/engine/ui";
import {UiLines} from "@jsengine/engine/ui/lines";
import {EditorAppBlueprintInputSystem} from "./blueprintCanvasInput";
import {EditorAppBlueprintCanvas, EditorAppBlueprintOverlay} from "./blueprintComponents";
import {drawGrid, drawOverlay, drawWires} from "./blueprintLineDrawing";
import {nodeBoxesOf} from "./blueprintNodeBoxes";
import {EditorAppBlueprintViewSystem} from "./blueprintViewPanel";
import {EditorAppProject} from "./editorAppProject";
import {copyLines, sameLines} from "./sceneViewOverlay";

const CANVAS_COMPONENTS = {write: {lines: UiLines}};
const OVERLAY_COMPONENTS = {write: {lines: UiLines, size: UiSize}};

function shownLines(lines: UiLines, drawn: UiLines): boolean {
    if (sameLines(lines, drawn)) return false;
    copyLines(lines, drawn);
    return true;
}

export class EditorAppBlueprintLinesSystem extends System {
    private readonly _canvases = this.createEntityQuery([EditorAppBlueprintCanvas, UiLines]);
    private readonly _overlays = this.createEntityQuery([EditorAppBlueprintOverlay, UiLines, UiSize]);
    private readonly _canvasLines = new UiLines();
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
        const layout = canvas?.editor.layout;
        this._canvasLines.clear();
        this._overlayLines.clear();
        if (canvas !== undefined && layout !== undefined) {
            const boxes = nodeBoxesOf(layout, canvas.view, look.placementStep), debug = blueprints.debug.shownOf(canvas.editor);
            drawGrid(this._canvasLines, canvas.view, size, look);
            drawWires(this._canvasLines, layout, boxes, canvas, look, debug);
            drawOverlay(this._overlayLines, layout, boxes, canvas, look, debug);
        }
        this._canvases.stream(CANVAS_COMPONENTS).consume(({lines}) => shownLines(lines, this._canvasLines) ? undefined : Unchanged);
        this._overlays.stream(OVERLAY_COMPONENTS).consume(({lines, size: overlaySize}) => {
            let changed = shownLines(lines, this._overlayLines);
            if (overlaySize.width !== size.width || overlaySize.height !== size.height) {
                overlaySize.width = size.width;
                overlaySize.height = size.height;
                changed = true;
            }
            return changed ? undefined : Unchanged;
        });
    }
}
