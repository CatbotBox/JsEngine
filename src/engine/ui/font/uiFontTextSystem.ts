import {System} from "../../core";
import type {SystemCtor, World} from "../../core";
import {activeRenderBackend} from "../../rendering/renderBackend";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {CanvasFontFace} from "../../rendering/text/canvasFontFace";
import type {GlyphCanvasFactory} from "../../rendering/text/glyphCanvas";
import type {TextColor} from "../../rendering/textColor";
import {DEFAULT_TEXT_FOREGROUND_RGB, resolveTextColorRgb} from "../../rendering/textColorPalette";
import {HostGlyphSource} from "../../rendering/text/hostGlyphSource";
import {UiLayoutHooks} from "../node/uiLayoutHooks";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import {UiFontTextMetrics} from "./uiFontTextMetrics";
import {UiFontTextPainter} from "./uiFontTextPainter";
import {UiFontTextSettings} from "./uiFontTextSettings";
import type {UiFontTextOptions} from "./uiFontTextSettings";

const CELL_GRID_BACKEND = "cells";

export function installUiFontText(world: World, options: UiFontTextOptions): void {
    world.resources.insert(Object.assign(new UiFontTextSettings(), options));
    world.ensureSystemExists(UiFontTextSystem);
}

export function installDefaultUiFontText(world: World): void {
    world.resources.getOrCreate(UiFontTextSettings);
    world.ensureSystemExists(UiFontTextSystem);
}

export class UiFontTextSystem extends System {
    private _family: string | undefined;
    private _sizeRows: number | undefined;
    private _defaultForeground: TextColor | undefined;
    private _canvas: GlyphCanvasFactory | undefined;
    private _metrics: UiFontTextMetrics | undefined;

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    protected onCreate() {
        this.follow();
    }

    protected override onDestroy(): void {
        this.uninstall();
    }

    onUpdate() {
        this.follow();
    }

    private follow(): void {
        const resources = this.world.resources;
        const settingsOrNone = resources.tryGet(UiFontTextSettings), canvasOrNone = resources.tryGet(HostGlyphSource)?.canvas;
        if (settingsOrNone?.family === this._family && settingsOrNone?.sizeRows === this._sizeRows
            && settingsOrNone?.defaultForeground === this._defaultForeground && canvasOrNone === this._canvas) return;
        this._family = settingsOrNone?.family;
        this._sizeRows = settingsOrNone?.sizeRows;
        this._defaultForeground = settingsOrNone?.defaultForeground;
        this._canvas = canvasOrNone;
        this.uninstall();
        if (settingsOrNone !== undefined && canvasOrNone !== undefined) this.install(settingsOrNone, canvasOrNone);
    }

    private install(settings: Readonly<UiFontTextSettings>, canvas: GlyphCanvasFactory): void {
        const resources = this.world.resources;
        if (activeRenderBackend(this.world) === CELL_GRID_BACKEND) return;
        const face = new CanvasFontFace(canvas, settings.family, settings.sizeRows);
        this._metrics = new UiFontTextMetrics(face, resources.insert(new UiFontTextPainter(face, resolveTextColorRgb(settings.defaultForeground, DEFAULT_TEXT_FOREGROUND_RGB))));
        resources.getOrCreate(UiLayoutHooks).text = this._metrics;
    }

    private uninstall(): void {
        const metrics = this._metrics;
        if (metrics === undefined) return;
        this._metrics = undefined;
        const resources = this.world.resources;
        if (resources.tryGet(UiFontTextPainter) === metrics.painter) resources.remove(UiFontTextPainter);
        const hooks = resources.tryGet(UiLayoutHooks);
        if (hooks?.text === metrics) hooks.text = undefined;
    }
}
