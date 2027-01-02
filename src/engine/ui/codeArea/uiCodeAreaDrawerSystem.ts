import {System} from "../../core";
import type {SystemCtor} from "../../core";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {UiContentDrawers} from "../node/uiContentDrawers";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiTextAreaDrawer} from "../textArea/uiTextAreaDrawer";
import {UiTextAreaDrawerSystem} from "../textArea/uiTextAreaDrawerSystem";
import {UiTextFieldDrawer} from "../textField/uiTextFieldDrawer";
import {UiTextFieldState} from "../textField/uiTextFieldState";
import {UiCodeArea} from "./uiCodeArea";
import {UiCodeAreaDrawer} from "./uiCodeAreaDrawer";

export class UiCodeAreaDrawerSystem extends System {
    private readonly _areas = this.createEntityQuery([UiCodeArea, UiTextFieldState]);
    private readonly _drawer = new UiCodeAreaDrawer(this);

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override derivesOnlyPresentation(): boolean {
        return true;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTextAreaDrawerSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiDrawListSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._areas);
    }

    protected override onDestroy(): void {
        const drawers = this.world.resources.tryGet(UiContentDrawers), {inner} = this._drawer;
        if (drawers === undefined || !drawers.drawers.includes(this._drawer)) return;
        drawers.remove(this._drawer);
        if (inner !== undefined) drawers.add(inner);
    }

    onUpdate() {
        const drawers = this.world.resources.getOrCreate(UiContentDrawers);
        const areaDrawer = drawers.drawers.find(drawer => drawer instanceof UiTextAreaDrawer), fieldDrawer = drawers.drawers.find(drawer => drawer instanceof UiTextFieldDrawer);
        if (areaDrawer instanceof UiTextAreaDrawer && areaDrawer.fieldDrawer === undefined && this._drawer.inner !== undefined) areaDrawer.wrap(this._drawer.inner);
        const wrapped = areaDrawer ?? fieldDrawer;
        if (wrapped !== undefined) {
            drawers.remove(wrapped);
            this._drawer.inner = wrapped;
        }
        if (!drawers.drawers.includes(this._drawer)) drawers.add(this._drawer);
    }
}
