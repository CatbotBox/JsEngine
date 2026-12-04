import {commandBufferOf, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {parentEntityOf} from "@jsengine/engine/scene";
import {Children, Parent} from "@jsengine/engine/translation";
import {UiOffset, UiSize, UiSortOrder, UiText} from "@jsengine/engine/ui";
import type {DockBounds, DockLayout} from "@jsengine/engine/ui";
import {floatingWindowPanel} from "../../model/floatingDockPanels";
import {keptOnSurface} from "../../model/floatingPanelBounds";
import type {FloatingPanelPlacement} from "../../model/floatingPanelBounds";
import {createFloatingPanelParts} from "./floatingPanelParts";
import type {FloatingPanelEntities} from "./floatingPanelParts";
import {floatingPanelPlacement} from "./floatingPanelPlacement";
import type {PanelContent} from "./floatingPanelPlacement";
import {destroyUiTrees} from "./uiTrees";

export const FLOATING_PANEL_FIRST_SORT_ORDER = 100;
export const FLOATING_PANEL_SORT_ORDER_STEP = 100;

export interface ShownFloatingPanel {
    readonly entities: FloatingPanelEntities;
    shown: DockBounds | undefined;
    placement: FloatingPanelPlacement | undefined;
}

export function moveUnder(world: World, entity: Entity, parent: Entity): void {
    const entityManager = world.entityManager;
    const link = entityManager.getComponent<Parent>(entity, Parent);
    if (link === undefined) {
        commandBufferOf(world).addComponent(entity, new Parent(parent));
        return;
    }
    if (link.entity === parent) return;
    if (entityManager.exists(link.entity)) entityManager.getComponent<Children>(link.entity, Children)?.removeChildKeepingOrder(entity);
    link.entity = parent;
    entityManager.getComponent<Children>(parent, Children)?.addChild(entity);
}

export class FloatingPanelRoots {
    public readonly shown = new Map<string, ShownFloatingPanel>();

    public constructor(private readonly _world: World) {
    }

    public sync(dock: Entity, layout: DockLayout, contents: ReadonlyMap<string, PanelContent>): void {
        const floating = new Set(layout.floating.map(floatingWindowPanel));
        for (const [panel, entry] of this.shown) {
            if (!floating.has(panel)) this.release(panel, entry, dock, contents.get(panel));
        }
        layout.floating.forEach((window, depth) => {
            const panel = floatingWindowPanel(window);
            if (panel === undefined) return;
            const entry = this.shown.get(panel) ?? this.created(panel);
            if (!this._world.entityManager.exists(entry.entities.root)) return;
            const content = contents.get(panel);
            entry.placement = floatingPanelPlacement(this._world, dock, content);
            entry.shown = entry.placement === undefined ? window.bounds : keptOnSurface(window.bounds, entry.placement);
            this.place(entry.entities, entry.shown, depth, content?.title ?? panel);
            if (content !== undefined) this.adopt(entry.entities, content.entity);
        });
    }

    private created(panel: string): ShownFloatingPanel {
        const entry: ShownFloatingPanel = {entities: createFloatingPanelParts(this._world, panel), shown: undefined, placement: undefined};
        this.shown.set(panel, entry);
        return entry;
    }

    private place(entities: FloatingPanelEntities, bounds: DockBounds, depth: number, title: string): void {
        const entityManager = this._world.entityManager;
        const offset = entityManager.getComponent<UiOffset>(entities.root, UiOffset)!, size = entityManager.getComponent<UiSize>(entities.root, UiSize)!;
        offset.x = bounds.x;
        offset.y = bounds.y;
        size.width = bounds.width;
        size.height = bounds.height;
        entityManager.getComponent<UiSortOrder>(entities.root, UiSortOrder)!.order = FLOATING_PANEL_FIRST_SORT_ORDER + depth * FLOATING_PANEL_SORT_ORDER_STEP;
        entityManager.getComponent<UiText>(entities.titleText, UiText)!.text = title;
    }

    private adopt(entities: FloatingPanelEntities, content: Entity): void {
        if (!this._world.entityManager.exists(content)) return;
        const parent = parentEntityOf(this._world, content);
        if (parent === entities.body) return;
        entities.contentParent = parent ?? NULL_ENTITY;
        moveUnder(this._world, content, entities.body);
    }

    private release(panel: string, entry: ShownFloatingPanel, dock: Entity, content: PanelContent | undefined): void {
        const world = this._world, entityManager = world.entityManager, entities = entry.entities;
        if (content !== undefined && entityManager.exists(content.entity) && parentEntityOf(world, content.entity) === entities.body) {
            moveUnder(world, content.entity, entityManager.exists(entities.contentParent) ? entities.contentParent : dock);
        }
        const buffer = commandBufferOf(world);
        if (entityManager.exists(entities.root)) destroyUiTrees(world, buffer, [entities.root]);
        else for (const part of [entities.grip, entities.body, entities.close, entities.titleText, entities.title, entities.root]) buffer.destroyEntity(part);
        this.shown.delete(panel);
    }
}
