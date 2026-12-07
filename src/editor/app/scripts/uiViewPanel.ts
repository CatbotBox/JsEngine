import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {NOT_IN_TREE, UiOffset, UiRect, UiScaleSnapping, UiSize, UiTreeIndex, UiWorldView} from "@jsengine/engine/ui";
import type {ProjectWorldSurface} from "../../model/projectWorldFrames";
import type {UiViewExtent} from "../../model/uiViewPlacement";
import {EditorAppUiView, EditorAppUiViewScreen} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {rescaledWorldView, worldViewPixelScaleFor} from "./uiDensity";
import type {EditorAppUiViews} from "./uiViews";

const UNSCALED = 1;
const FIXED_MODE = "fixed";
const STAGE_COMPONENTS = {read: {rect: UiRect}};
const SCREEN_COMPONENTS = {write: {view: UiWorldView, offset: UiOffset, size: UiSize}};
const WITH_ENTITY = {includeEntity: true as const};

function extentOf(surface: ProjectWorldSurface): UiViewExtent {
    return surface.kind === "cells" ? {width: surface.columns, height: surface.rows} : {width: surface.widthPx, height: surface.heightPx};
}

function naturalExtentOf(gameOrNone: ProjectWorldSurface | undefined, pixelScale: number, rootScale: number, snapping: UiScaleSnapping): UiViewExtent | undefined {
    if (gameOrNone === undefined) return undefined;
    const game = extentOf(gameOrNone);
    const unitX = snapping.deviceUnitsPerUiUnitX(rootScale), unitY = snapping.deviceUnitsPerUiUnitY(rootScale);
    if (!(unitX > 0) || !(unitY > 0)) return undefined;
    return {width: game.width * pixelScale * rootScale / unitX, height: game.height * pixelScale * rootScale / unitY};
}

function storedIfChanged(current: number, wanted: number, store: (value: number) => void): boolean {
    if (current === wanted) return false;
    store(wanted);
    return true;
}

export class EditorAppUiViewSystem extends System {
    private readonly _stages = this.createEntityQuery([EditorAppUiView, UiRect]);
    private readonly _screens = this.createEntityQuery([EditorAppUiViewScreen, UiWorldView, UiOffset, UiSize, UiRect]);

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireQueryOrResourceForUpdate(this._stages, EditorAppProject);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const project = resources.getOrCreate(EditorAppProject);
        const state = project.uiView;
        const session = project.session;
        const controller = state.bind(project.workspace);
        const frames = session?.sceneViews.openUi(session.frames);
        const snapping = resources.getOrCreate(UiScaleSnapping);
        const gameSurface = session?.sceneViews.uiGameSurface;
        this.placeStage(state, resources.tryGet(UiTreeIndex));
        const pixelScale = worldViewPixelScaleFor(this.world);
        this._screens.stream(SCREEN_COMPONENTS).consume(({view, offset, size}) => {
            let changed = rescaledWorldView(view, pixelScale);
            if (view.source !== frames) {
                view.source = frames;
                changed = true;
            }
            const scale = state.rootScale;
            state.frame = naturalExtentOf(gameSurface, pixelScale, scale, snapping);
            const placement = controller?.placement();
            if (placement === undefined) return changed ? undefined : Unchanged;
            if (size.widthMode !== FIXED_MODE || size.heightMode !== FIXED_MODE) {
                size.widthMode = size.heightMode = FIXED_MODE;
                changed = true;
            }
            changed = storedIfChanged(offset.x, placement.left / scale, value => offset.x = value) || changed;
            changed = storedIfChanged(offset.y, placement.top / scale, value => offset.y = value) || changed;
            changed = storedIfChanged(size.width, placement.width / scale, value => size.width = value) || changed;
            changed = storedIfChanged(size.height, placement.height / scale, value => size.height = value) || changed;
            return changed ? undefined : Unchanged;
        });
        if (state.stage !== undefined) controller?.tick();
    }

    private placeStage(state: EditorAppUiViews, treeOrNone: UiTreeIndex | undefined): void {
        state.stage = undefined;
        state.stageBox = undefined;
        state.panel = undefined;
        this._stages.stream(STAGE_COMPONENTS, WITH_ENTITY).consume(({entity, rect}) => {
            const node = treeOrNone === undefined ? NOT_IN_TREE : treeOrNone.indexOf(entity);
            if (treeOrNone === undefined || node === NOT_IN_TREE || state.stage !== undefined) return;
            const scale = treeOrNone.rootScaleOf(node);
            const left = rect.x * scale, top = rect.y * scale;
            state.stage = entity;
            state.rootScale = scale;
            state.stageBox = {left, top, right: left + rect.width * scale, bottom: top + rect.height * scale};
            state.panel = {width: rect.width * scale, height: rect.height * scale};
        });
    }
}
