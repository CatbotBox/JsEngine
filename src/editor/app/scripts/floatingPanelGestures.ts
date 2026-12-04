import {ComponentType} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {PointerButton} from "@jsengine/engine/input";
import {parentEntityOf, untrackedComponentOf} from "@jsengine/engine/scene";
import {UiPointerDowns} from "@jsengine/engine/ui";
import type {DockBounds, UiEvent, UiEvents} from "@jsengine/engine/ui";
import {movedBounds, resizedBounds} from "../../model/floatingPanelBounds";
import type {FloatingPanelPlacement} from "../../model/floatingPanelBounds";
import type {DockPanelId} from "../../project/dockPanelIds";
import {EditorAppFloatingPanel, EditorAppFloatingPanelPart, FLOATING_PANEL_PARTS} from "./floatingPanelComponents";
import type {ShownFloatingPanel} from "./floatingPanelRoots";

export interface FloatingPanelActions {
    placePanel(panel: DockPanelId, bounds: DockBounds): void;

    raisePanel(panel: DockPanelId): void;

    dockPanel(panel: DockPanelId): void;
}

interface FloatingPanelGesture {
    readonly panel: DockPanelId;
    readonly target: Entity;
    readonly resizes: boolean;
    readonly start: DockBounds;
    readonly startX: number;
    readonly startY: number;
    readonly placement: FloatingPanelPlacement;
}

const NO_ORIGINS: readonly Entity[] = [];

function partOf(world: World, entity: Entity): Readonly<EditorAppFloatingPanelPart> | undefined {
    return world.entityManager.exists(entity) ? untrackedComponentOf<EditorAppFloatingPanelPart>(world, entity, ComponentType.of(EditorAppFloatingPanelPart)) : undefined;
}

export function floatingPanelUnder(world: World, entity: Entity): DockPanelId | undefined {
    for (let node: Entity | undefined = entity; node !== undefined; node = parentEntityOf(world, node)) {
        const root = untrackedComponentOf<EditorAppFloatingPanel>(world, node, ComponentType.of(EditorAppFloatingPanel));
        if (root !== undefined) return root.panel as DockPanelId;
    }
    return undefined;
}

export class FloatingPanelGestures {
    private _gesture: FloatingPanelGesture | undefined = undefined;

    public get active(): boolean {
        return this._gesture !== undefined;
    }

    public apply(world: World, events: UiEvents, shown: ReadonlyMap<string, ShownFloatingPanel>, actions: FloatingPanelActions): void {
        for (const origin of world.resources.tryGet(UiPointerDowns)?.origins ?? NO_ORIGINS) {
            const panel = floatingPanelUnder(world, origin);
            if (panel !== undefined) actions.raisePanel(panel);
        }
        for (const event of events.events) this.handle(world, event, shown, actions);
        if (this._gesture !== undefined && !shown.has(this._gesture.panel)) this._gesture = undefined;
    }

    private handle(world: World, event: UiEvent, shown: ReadonlyMap<string, ShownFloatingPanel>, actions: FloatingPanelActions): void {
        const gesture = this._gesture;
        switch (event.type) {
            case "press":
                if (event.button === PointerButton.Left) this.begin(world, event.target, event.x, event.y, shown);
                return;
            case "drag":
                if (gesture === undefined || event.target !== gesture.target) return;
                actions.placePanel(gesture.panel, gesture.resizes
                    ? resizedBounds(gesture.start, event.x - gesture.startX, event.y - gesture.startY, gesture.placement)
                    : movedBounds(gesture.start, event.x - gesture.startX, event.y - gesture.startY, gesture.placement));
                return;
            case "release":
                if (gesture !== undefined && event.target === gesture.target) this._gesture = undefined;
                return;
            case "click": {
                const part = partOf(world, event.target);
                if (event.button === PointerButton.Left && part?.part === FLOATING_PANEL_PARTS.close) actions.dockPanel(part.panel as DockPanelId);
                return;
            }
            default:
                return;
        }
    }

    private begin(world: World, target: Entity, x: number, y: number, shown: ReadonlyMap<string, ShownFloatingPanel>): void {
        const part = partOf(world, target);
        if (part === undefined || (part.part !== FLOATING_PANEL_PARTS.title && part.part !== FLOATING_PANEL_PARTS.grip)) return;
        const entry = shown.get(part.panel);
        if (entry?.shown === undefined || entry.placement === undefined) return;
        this._gesture = {panel: part.panel as DockPanelId, target, resizes: part.part === FLOATING_PANEL_PARTS.grip, start: entry.shown, startX: x, startY: y, placement: entry.placement};
    }
}
