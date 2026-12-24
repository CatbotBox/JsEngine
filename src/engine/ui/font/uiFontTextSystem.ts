import {System} from "../../core";
import type {SystemCtor, World} from "../../core";
import {activeRenderBackend} from "../../rendering/renderBackend";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {CanvasFontFace} from "../../rendering/text/canvasFontFace";
import {DEFAULT_TEXT_FOREGROUND_RGB, resolveTextColorRgb} from "../../rendering/textColorPalette";
import {HostGlyphSource} from "../../rendering/text/hostGlyphSource";
import {UiLayoutHooks} from "../node/uiLayoutHooks";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import {UiFontTextMetrics} from "./uiFontTextMetrics";
import {UiFontTextPainter} from "./uiFontTextPainter";
import {UiFontTextSettings} from "./uiFontTextSettings";
import type {UiFontTextOptions} from "./uiFontTextSettings";

const CELL_GRID_BACKEND = "cells";
const FOLLOWED_SETTINGS: readonly (keyof UiFontTextOptions)[] = ["family", "sizeRows", "defaultForeground", "headingFamily", "codeFamily"];

function sameSettings(settings: UiFontTextOptions | undefined, applied: UiFontTextOptions | undefined): boolean {
    for (const key of FOLLOWED_SETTINGS) if (settings?.[key] !== applied?.[key]) return false;
    return true;
}

export function installUiFontText(world: World, options: UiFontTextOptions): void {
    world.resources.insert(Object.assign(new UiFontTextSettings(), options));
    world.ensureSystemExists(UiFontTextSystem);
}

export function installDefaultUiFontText(world: World): void {
    world.resources.getOrCreate(UiFontTextSettings);
    world.ensureSystemExists(UiFontTextSystem);
}

export class UiFontTextSystem extends System {
    private _applied: UiFontTextOptions | undefined;
    private _host: HostGlyphSource | undefined;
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

    public reloadFaces(): void {
        this._applied = undefined;
        this.follow();
    }

    private follow(): void {
        const resources = this.world.resources;
        const settingsOrNone = resources.tryGet(UiFontTextSettings), hostOrNone = resources.tryGet(HostGlyphSource);
        if (hostOrNone === this._host && sameSettings(settingsOrNone, this._applied)) return;
        this.uninstall();
        this._applied = settingsOrNone && {...settingsOrNone};
        this._host = hostOrNone;
        if (settingsOrNone !== undefined && hostOrNone !== undefined) this.install(settingsOrNone, hostOrNone);
    }

    private install({family, sizeRows, defaultForeground, headingFamily, codeFamily}: Readonly<UiFontTextSettings>, host: HostGlyphSource): void {
        const resources = this.world.resources, canvas = host.canvas;
        if (codeFamily !== undefined) host.familySource = host.source.withFamily?.(codeFamily);
        if (canvas === undefined || activeRenderBackend(this.world) === CELL_GRID_BACKEND) return;
        const face = new CanvasFontFace(canvas, family, sizeRows);
        const headingFace = headingFamily === undefined ? face : new CanvasFontFace(canvas, headingFamily, sizeRows);
        this._metrics = new UiFontTextMetrics(resources.insert(new UiFontTextPainter(face, resolveTextColorRgb(defaultForeground, DEFAULT_TEXT_FOREGROUND_RGB), headingFace)));
        resources.getOrCreate(UiLayoutHooks).text = this._metrics;
    }

    private uninstall(): void {
        if (this._host !== undefined) this._host.familySource = undefined;
        const metrics = this._metrics;
        if (metrics === undefined) return;
        this._metrics = undefined;
        const resources = this.world.resources;
        if (resources.tryGet(UiFontTextPainter) === metrics.painter) resources.remove(UiFontTextPainter);
        const hooks = resources.tryGet(UiLayoutHooks);
        if (hooks?.text === metrics) hooks.text = undefined;
    }
}
