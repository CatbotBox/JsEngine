import {System} from "../../core";
import type {SystemCtor, World} from "../../core";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {UiContentDrawers} from "../node/uiContentDrawers";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {paintsUiPixels} from "../node/uiPixelPaintTarget";
import {UiBoxPaintRules} from "./uiBoxPaint";
import type {UiBoxPaintRule} from "./uiBoxPaint";
import {UiBoxPaintDrawer} from "./uiBoxPaintDrawer";

export function installUiBoxPaint(world: World, rules: readonly UiBoxPaintRule[]): void {
    world.resources.getOrCreate(UiBoxPaintRules).rules = rules;
    world.ensureSystemExists(UiBoxPaintSystem);
}

export class UiBoxPaintSystem extends System {
    private readonly _drawer = new UiBoxPaintDrawer(this);
    private _drawing = false;

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiDrawListSystem];
    }

    protected onCreate() {
        this.startDrawing();
    }

    protected override onDestroy(): void {
        if (this._drawing) this.world.resources.tryGet(UiContentDrawers)?.remove(this._drawer);
    }

    onUpdate() {
        this.startDrawing();
    }

    private startDrawing(): void {
        if (this._drawing || !paintsUiPixels(this.world)) return;
        this.world.resources.getOrCreate(UiContentDrawers).add(this._drawer);
        this._drawing = true;
    }
}
