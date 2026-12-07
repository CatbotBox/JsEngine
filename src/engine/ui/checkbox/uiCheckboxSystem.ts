import {System} from "../../core";
import type {SystemCtor, World} from "../../core";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import type {RenderPassKind} from "../../rendering/renderPasses";
import {UiToggle} from "../controls/uiToggle";
import {UiToggleDrawer} from "../controls/uiToggleDrawer";
import {UiContentDrawers} from "../node/uiContentDrawers";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {paintsUiPixels} from "../node/uiPixelPaintTarget";
import {UiCheckboxDrawer} from "./uiCheckboxDrawer";

export function installUiCheckboxes(world: World): void {
    world.ensureSystemExists(UiCheckboxSystem);
}

export class UiCheckboxSystem extends System {
    public static readonly renderPass: RenderPassKind = "uiToggles";

    private readonly _toggles = this.createEntityQuery([UiToggle]);
    private readonly _drawer = new UiCheckboxDrawer(this);

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiDrawListSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._toggles);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiContentDrawers)?.remove(this._drawer);
    }

    onUpdate() {
        if (!paintsUiPixels(this.world)) return;
        const drawers = this.world.resources.getOrCreate(UiContentDrawers);
        for (const drawer of drawers.drawers) {
            if (drawer instanceof UiToggleDrawer) drawers.remove(drawer);
        }
        if (!drawers.drawers.includes(this._drawer)) drawers.add(this._drawer);
    }
}
