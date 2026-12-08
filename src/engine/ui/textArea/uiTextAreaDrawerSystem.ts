import {System} from "../../core";
import type {SystemCtor} from "../../core";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {UiContentDrawers} from "../node/uiContentDrawers";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiTextFieldDrawer} from "../textField/uiTextFieldDrawer";
import {UiTextFieldState} from "../textField/uiTextFieldState";
import {UiTextArea} from "./uiTextArea";
import {UiTextAreaDrawer} from "./uiTextAreaDrawer";

export class UiTextAreaDrawerSystem extends System {
    private readonly _areas = this.createEntityQuery([UiTextArea, UiTextFieldState]);
    private readonly _drawer = new UiTextAreaDrawer(this);

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override derivesOnlyPresentation(): boolean {
        return true;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiDrawListSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._areas);
    }

    protected override onDestroy(): void {
        const drawers = this.world.resources.tryGet(UiContentDrawers);
        if (drawers === undefined || !drawers.drawers.includes(this._drawer)) return;
        drawers.remove(this._drawer);
        const fieldDrawer = this._drawer.fieldDrawer;
        if (fieldDrawer !== undefined) drawers.add(fieldDrawer);
    }

    onUpdate() {
        const drawers = this.world.resources.getOrCreate(UiContentDrawers);
        const fieldDrawer = drawers.drawers.find(drawer => drawer instanceof UiTextFieldDrawer);
        if (fieldDrawer !== undefined) {
            drawers.remove(fieldDrawer);
            this._drawer.wrap(fieldDrawer);
        }
        if (!drawers.drawers.includes(this._drawer)) drawers.add(this._drawer);
    }
}
