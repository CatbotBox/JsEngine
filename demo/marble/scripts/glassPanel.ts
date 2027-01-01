import {Component, System, Unchanged} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import type {Int} from "@jsengine/engine/scene";
import {TextColor} from "@jsengine/engine/rendering";
import {UI_LOOKS, UiBox, uiLookOf} from "@jsengine/engine/ui";
import {boxPaintOf, UI_HAIRLINE_EDGES, UiBoxPaint, UiBoxPaintSystem} from "@jsengine/engine/ui/boxPaint";
import {MarbleUiStyle} from "../generated/resources";
import {MARBLE_CATEGORY} from "./components";

const NO_BORDER = "none";
const NO_OUTLINE_PX = 0;
const SOLID_OPACITY = 1;
const WITH_ENTITIES = {includeDisabled: true, includeEntity: true} as const;

export class GlassPanel extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public fillOpacity = SOLID_OPACITY;
    public outlinePx: Int = 1;
    public cornerRadius = 0;
}

const PANEL_ROWS = {read: {glass: GlassPanel}, write: {box: UiBox}};

interface Glazing {
    readonly entity: Entity;
    readonly paint: UiBoxPaint;
}

export class MarbleGlassPanelSystem extends System {
    private readonly _panels = this.createEntityQuery([GlassPanel, UiBox]);
    private readonly _glazings: Glazing[] = [];
    private _fill: TextColor = TextColor.DEFAULT;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleUiStyle);
        this.requireAnyForUpdate(this._panels);
        this.world.ensureSystemExists(UiBoxPaintSystem);
    }

    onUpdate(): void {
        if (uiLookOf(this.world) !== UI_LOOKS.window) return;
        this._glazings.length = 0;
        this._fill = this.world.resources.get(MarbleUiStyle).glassFill;
        this._panels.stream(PANEL_ROWS, WITH_ENTITIES).consume(this.glaze);
        const entityManager = this.entityManager;
        for (const glazing of this._glazings) entityManager.addComponent(glazing.entity, glazing.paint);
    }

    private readonly glaze = ({entity, glass, box}: {entity: Entity; glass: Readonly<GlassPanel>; box: UiBox}): typeof Unchanged | undefined => {
        if (this.entityManager.hasComponent(entity, UiBoxPaint)) return Unchanged;
        const solid = glass.fillOpacity >= SOLID_OPACITY;
        const paint = boxPaintOf({
            fillColor: solid ? TextColor.DEFAULT : this._fill,
            fillOpacity: glass.fillOpacity,
            hairlineEdges: glass.outlinePx > NO_OUTLINE_PX ? UI_HAIRLINE_EDGES.all : UI_HAIRLINE_EDGES.none,
            hairlinePx: glass.outlinePx,
            hairlineColor: box.borderColor,
        });
        this._glazings.push({entity, paint});
        box.background = solid ? this._fill : TextColor.DEFAULT;
        box.border = NO_BORDER;
        box.cornerRadius = glass.cornerRadius;
        return undefined;
    };
}
