import {NetworkRoles, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {HALF} from "@jsengine/engine/math";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {UiDrawListSystem, UiLayoutSystem, UiPopupPlacementSystem, UiRect} from "@jsengine/engine/ui";
import {pixelsPerColumnIn} from "../look/uiSpace";
import {SwarmHud} from "./hudComponents";
import {showNode} from "./hudLabels";
import {tipDisplayOf} from "./tipDisplay";

const NO_LENGTH = 0;
const HUD_ROW = {hud: SwarmHud};

interface Bounds {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
}

function overlaps(a: Bounds, b: Bounds): boolean {
    return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

export class SwarmTipRoomSystem extends System {
    private _huds = this.createEntityQuery([SwarmHud]);
    private _layout!: UiLayoutSystem;
    private _tipColumns = NO_LENGTH;
    private _tipRows = NO_LENGTH;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiPopupPlacementSystem, UiDrawListSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._huds);
        this._layout = this.world.getOrCreateSystem(UiLayoutSystem);
    }

    onUpdate(): void {
        const hud = this._huds.tryGetSingleton(HUD_ROW)?.hud, display = tipDisplayOf(this.world);
        if (hud === undefined || display.wanted === undefined) return;
        const laidOut = this.entityManager.isEnabled(hud.tip);
        if (laidOut) this.measureTip(hud.tip);
        const fits = this.tipFits(hud);
        if (fits !== laidOut) {
            showNode(this.world, hud.tip, fits);
            this._layout.update();
        }
        if (fits) display.wantedTipShown();
    }

    private measureTip(tip: Entity): void {
        const rect = this.entityManager.getComponent<UiRect>(tip, UiRect);
        this._tipColumns = rect?.width ?? NO_LENGTH;
        this._tipRows = rect?.height ?? NO_LENGTH;
    }

    private tipFits(hud: Readonly<SwarmHud>): boolean {
        const tip = this.tipBounds(hud);
        if (tip === undefined) return true;
        return [hud.banner, hud.bossIntro, hud.augmentChoice, hud.gameOver].every(panel => {
            const bounds = this.boundsOf(panel);
            return bounds === undefined || !overlaps(tip, bounds);
        });
    }

    private tipBounds(hud: Readonly<SwarmHud>): Bounds | undefined {
        const toasts = this.boundsOf(hud.toasts), pixelsPerColumn = pixelsPerColumnIn(this.world, hud.tip);
        if (toasts === undefined) return undefined;
        const centre = (toasts.left + toasts.right) * HALF, halfWidth = this._tipColumns * pixelsPerColumn * HALF;
        return {left: centre - halfWidth, right: centre + halfWidth, top: toasts.bottom - this._tipRows * pixelsPerColumn, bottom: toasts.bottom};
    }

    private boundsOf(node: Entity): Bounds | undefined {
        const rect = this.entityManager.isEnabled(node) ? this.entityManager.getComponent<UiRect>(node, UiRect) : undefined;
        if (rect === undefined) return undefined;
        const pixelsPerColumn = pixelsPerColumnIn(this.world, node);
        return {
            left: rect.x * pixelsPerColumn, top: rect.y * pixelsPerColumn,
            right: (rect.x + rect.width) * pixelsPerColumn, bottom: (rect.y + rect.height) * pixelsPerColumn,
        };
    }
}
