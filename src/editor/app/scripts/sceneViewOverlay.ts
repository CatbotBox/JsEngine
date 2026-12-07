import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import type {TextColor} from "@jsengine/engine/rendering";
import {UI_LINE_FLOATS, UI_LINE_X0, UI_LINE_X1, UI_LINE_Y0, UI_LINE_Y1, UiLines} from "@jsengine/engine/ui/lines";
import type {ReadonlyUiLines} from "@jsengine/engine/ui/lines";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import type {SelectionHierarchy} from "../../model/sceneSelectionShapes";
import {EditorAppSceneView} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSceneInputSystem} from "./sceneViewInput";
import {EditorAppSceneViewSystem} from "./sceneViewPanel";
import {drawSceneOverlay} from "./sceneOverlayLines";

const LINES_COMPONENTS = {write: {lines: UiLines}};
const WITH_ENTITY = {includeEntity: true as const};
const UNSCALED = 1;

function sameArrays(a: ArrayLike<number>, b: ArrayLike<number>, length: number): boolean {
    for (let index = 0; index < length; index++) if (a[index] !== b[index]) return false;
    return true;
}

export function sameLines(a: ReadonlyUiLines, b: ReadonlyUiLines): boolean {
    const count = a.count;
    return count === b.count && sameArrays(a.points, b.points, count * UI_LINE_FLOATS) && sameArrays(a.colors, b.colors, count) && sameArrays(a.thicknesses, b.thicknesses, count);
}

export function copyLines(into: UiLines, from: ReadonlyUiLines): void {
    into.clear();
    const points = from.points;
    for (let line = 0; line < from.count; line++) {
        const base = line * UI_LINE_FLOATS;
        into.line(points[base + UI_LINE_X0], points[base + UI_LINE_Y0], points[base + UI_LINE_X1], points[base + UI_LINE_Y1], from.colors[line] as TextColor, from.thicknesses[line]);
    }
}

export class EditorAppSceneOverlaySystem extends System {
    private readonly _views = this.createEntityQuery([EditorAppSceneView, UiLines]);
    private readonly _drawn = new UiLines();

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppSceneViewSystem, EditorAppSceneInputSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._views);
    }

    onUpdate(): void {
        const project = this.world.resources.getOrCreate(EditorAppProject);
        const registry = project.sceneViews, workspace = project.workspace;
        const hierarchy: SelectionHierarchy = {selection: workspace?.selection ?? [], parentOf: entity => workspace?.summaryOf(entity)?.parent};
        this._views.stream(LINES_COMPONENTS, WITH_ENTITY).consume(({entity, lines}) => {
            const view = registry.all.find(candidate => candidate.entity === entity);
            drawSceneOverlay(this._drawn, view?.controller.overlay(), hierarchy, view?.rootScale ?? UNSCALED);
            if (sameLines(lines, this._drawn)) return Unchanged;
            copyLines(lines, this._drawn);
            return undefined;
        });
    }
}
