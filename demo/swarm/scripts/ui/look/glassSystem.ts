import {NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {activeRenderBackend, TextColor} from "@jsengine/engine/rendering";
import {UiBox, UiLayout} from "@jsengine/engine/ui";
import {boxPaintOf, UI_HAIRLINE_EDGES, UiBoxPaint, UiBoxPaintSystem} from "@jsengine/engine/ui/boxPaint";
import {SwarmHudSystem} from "../hud/hud";
import {SwarmGlass} from "./lookComponents";
import {drawsInCells} from "./uiSpace";

const NO_BORDER = "none";
const NO_EDGE_PX = 0;
const EDGE_PADDING_COLUMNS = 1;
const EDGE_PADDING_ROWS = 0.5;
const GLASS_ROWS = {read: {glass: SwarmGlass}, write: {box: UiBox}};
const EVERY_NODE = {includeDisabled: true, includeEntity: true} as const;

interface NewPaint {
    readonly entity: Entity;
    readonly paint: UiBoxPaint;
}

export class SwarmGlassSystem extends System {
    private _panels = this.createEntityQuery([SwarmGlass, UiBox]);
    private readonly _newPaints: NewPaint[] = [];

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmHudSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._panels);
        this.world.ensureSystemExists(UiBoxPaintSystem);
    }

    onUpdate(): void {
        if (activeRenderBackend(this.world) === undefined) return;
        const inCells = drawsInCells(this.world);
        this._newPaints.length = 0;
        this._panels.stream(GLASS_ROWS, EVERY_NODE).forEach(({entity, glass, box}) => {
            if (TextColor.isDefault(box.background) || (inCells && box.border === NO_BORDER)) return Unchanged;
            if (!inCells) this.glaze(entity, glass, box);
            box.background = TextColor.DEFAULT;
            return undefined;
        });
        for (const {entity, paint} of this._newPaints) this.world.entityManager.addComponent(entity, paint);
    }

    private glaze(entity: Entity, glass: Readonly<SwarmGlass>, box: UiBox): void {
        const known = this.world.entityManager.getComponent<UiBoxPaint>(entity, UiBoxPaint);
        if (known !== undefined) {
            known.fillColor = box.background;
            return;
        }
        const hairlineEdges = glass.edgePx > NO_EDGE_PX ? UI_HAIRLINE_EDGES.all : UI_HAIRLINE_EDGES.none;
        this._newPaints.push({entity, paint: boxPaintOf({fillColor: box.background, fillOpacity: glass.fillOpacity, hairlineEdges, hairlinePx: glass.edgePx, hairlineColor: box.borderColor})});
        if (box.border === NO_BORDER) return;
        box.border = NO_BORDER;
        this.padEdges(entity);
    }

    private padEdges(entity: Entity): void {
        const layout = this.world.entityManager.getComponent<UiLayout>(entity, UiLayout);
        if (layout === undefined) return;
        layout.paddingLeft += EDGE_PADDING_COLUMNS;
        layout.paddingRight += EDGE_PADDING_COLUMNS;
        layout.paddingTop += EDGE_PADDING_ROWS;
        layout.paddingBottom += EDGE_PADDING_ROWS;
    }
}
