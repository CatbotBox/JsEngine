import {Component, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {ComponentCtor, Entity} from "@jsengine/engine/core";
import {NameMenuButton} from "@jsengine/engine/leaderboards/menu";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {TextColor} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {UI_LOOKS, UiButton, UiFocus, uiLookOf} from "@jsengine/engine/ui";
import {boxPaintOf, UI_HAIRLINE_EDGES, UiBoxPaint} from "@jsengine/engine/ui/boxPaint";
import {enabledMenuButtonOf} from "@jsengine/engine/ui/gameMenu";
import type {MenuButtonComponent} from "@jsengine/engine/ui/gameMenu";
import {MarbleUiStyle} from "../generated/resources";
import {MARBLE_CATEGORY} from "./components";
import {MarbleMenuButton} from "./menuComponents";

const BUTTON_TYPES: readonly ComponentCtor<MenuButtonComponent>[] = [MarbleMenuButton, NameMenuButton];
const ROW_OUTLINE_PX = 1;
const NO_OPACITY = 0;
const OPAQUE = 1;

export class MenuRow extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class MarbleMenuSelectionSystem extends System {
    private _selected: Entity = NULL_ENTITY;
    private _plainText: TextColor = TextColor.DEFAULT;
    private _litRow: Entity = NULL_ENTITY;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleUiStyle);
        this.requireResourceForUpdate(UiFocus);
    }

    onUpdate(): void {
        const style = this.world.resources.get(MarbleUiStyle), selected = this.selectedButton();
        if (selected !== this._selected) {
            this.restore();
            this._selected = selected;
            this._plainText = this.buttonOf(selected)?.foreground ?? TextColor.DEFAULT;
            this.lightRow(this.rowOf(selected), style);
        }
        const button = this.buttonOf(selected);
        if (button === undefined || button.foreground === style.button.selectedText) return;
        this._plainText = button.foreground;
        button.foreground = style.button.selectedText;
        button.hoveredBackground = style.button.selectedHoverFill;
    }

    private selectedButton(): Entity {
        const {focusVisible, focused} = this.world.resources.get(UiFocus);
        return focusVisible && BUTTON_TYPES.some(type => enabledMenuButtonOf(this.world, focused, type) !== undefined) ? focused : NULL_ENTITY;
    }

    private buttonOf(entity: Entity): UiButton | undefined {
        return this.world.entityManager.exists(entity) ? this.world.entityManager.getComponent<UiButton>(entity, UiButton) : undefined;
    }

    private restore(): void {
        const button = this.buttonOf(this._selected);
        if (button === undefined) return;
        button.foreground = this._plainText;
        button.hoveredBackground = TextColor.DEFAULT;
    }

    private rowOf(button: Entity): Entity {
        const entities = this.world.entityManager;
        if (button === NULL_ENTITY || uiLookOf(this.world) !== UI_LOOKS.window) return NULL_ENTITY;
        const parent = entities.getComponent<Parent>(button, Parent)?.entity ?? NULL_ENTITY;
        return entities.exists(parent) && entities.hasComponent(parent, MenuRow) ? parent : NULL_ENTITY;
    }

    private lightRow(row: Entity, style: MarbleUiStyle): void {
        const entities = this.world.entityManager;
        const former = entities.exists(this._litRow) ? entities.getComponent<UiBoxPaint>(this._litRow, UiBoxPaint) : undefined;
        if (former !== undefined) Object.assign(former, {fillOpacity: NO_OPACITY, hairlineEdges: UI_HAIRLINE_EDGES.none});
        this._litRow = row;
        if (row === NULL_ENTITY) return;
        const paint = boxPaintOf({fillColor: style.row.selectedFill, fillOpacity: OPAQUE, hairlineEdges: UI_HAIRLINE_EDGES.all, hairlinePx: ROW_OUTLINE_PX, hairlineColor: style.row.selectedOutline});
        const present = entities.getComponent<UiBoxPaint>(row, UiBoxPaint);
        if (present === undefined) entities.addComponent(row, paint);
        else Object.assign(present, {fillOpacity: OPAQUE, hairlineEdges: UI_HAIRLINE_EDGES.all});
    }
}
