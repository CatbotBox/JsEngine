import type {Entity, EntityQuery, World} from "@jsengine/engine/core";
import {parentEntityOf} from "@jsengine/engine/scene";
import {UiDockState, UiRect} from "@jsengine/engine/ui";
import type {DockBounds, DockSize} from "@jsengine/engine/ui";
import type {FloatingPanelPlacement} from "../../model/floatingPanelBounds";
import {EditorAppPanel} from "./components";
import {editorAppLookOf} from "./editorAppLook";
import {floatingPanelChrome} from "./floatingPanelParts";
import {shownInUi} from "./shownInUi";

export interface PanelContent {
    readonly entity: Entity;
    readonly title: string;
    readonly minimum: DockSize;
}

export type PanelQuery = EntityQuery<(typeof EditorAppPanel)[]>;

const NO_EXTENT = 0;
const NO_SIZE: DockSize = {width: NO_EXTENT, height: NO_EXTENT};
const INCLUDE_DISABLED = true;
const EVERY_PANEL = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};

export function panelContents(query: PanelQuery): Map<string, PanelContent> {
    const contents = new Map<string, PanelContent>();
    query.stream({read: {panel: EditorAppPanel}}, EVERY_PANEL).consume(({entity, panel}) => {
        contents.set(panel.panel, {entity, title: panel.title, minimum: {width: panel.minimumWidth, height: panel.minimumHeight}});
    });
    return contents;
}

function boundsOfRect(rect: Readonly<UiRect>): DockBounds | undefined {
    return rect.width > NO_EXTENT && rect.height > NO_EXTENT ? {x: rect.x, y: rect.y, width: rect.width, height: rect.height} : undefined;
}

export function uiSurfaceOf(world: World, entity: Entity): DockSize | undefined {
    const entityManager = world.entityManager;
    let top = entity;
    for (let parent = parentEntityOf(world, top); parent !== undefined && entityManager.hasComponent(parent, UiRect); parent = parentEntityOf(world, top)) top = parent;
    const rect = entityManager.getComponent<UiRect>(top, UiRect);
    return rect === undefined ? undefined : boundsOfRect(rect);
}

export function floatingPanelPlacement(world: World, dock: Entity, content: PanelContent | undefined): FloatingPanelPlacement | undefined {
    const surface = uiSurfaceOf(world, dock);
    if (surface === undefined) return undefined;
    const chrome = floatingPanelChrome(world), minimum = content?.minimum ?? NO_SIZE;
    return {surface, minimum: {width: minimum.width + chrome.width, height: minimum.height + chrome.height}, step: editorAppLookOf(world).floatingPanelStep};
}

export function shownStackBounds(world: World, dock: Entity, stackId: string): DockBounds | undefined {
    const stack = world.entityManager.getComponent<UiDockState>(dock, UiDockState)?.nodes.get(stackId);
    if (stack === undefined || !shownInUi(world, stack)) return undefined;
    const rect = world.entityManager.getComponent<UiRect>(stack, UiRect);
    return rect === undefined ? undefined : boundsOfRect(rect);
}
