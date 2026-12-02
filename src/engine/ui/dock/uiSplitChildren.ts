import type {Entity, EntityManager} from "../../core";
import type {DockSpan} from "./dockGeometry";
import type {UiDirection} from "../layout/flexStyle";
import {UiOffset} from "../node/uiOffset";
import {UiRect} from "../node/uiRect";
import type {UiTreeIndex} from "../node/uiTreeIndex";

const EMPTY_SPAN: DockSpan = {start: 0, end: 0};

export function inFlowChildrenOf(entityManager: EntityManager, tree: UiTreeIndex, node: number, into: Entity[]): Entity[] {
    into.length = 0;
    const end = tree.subtreeEnd[node];
    for (let child = node + 1; child < end; child = tree.subtreeEnd[child]) {
        const entity = tree.entities[child];
        if (!entityManager.hasComponent(entity, UiOffset)) into.push(entity);
    }
    return into;
}

export function childSpansAlong(entityManager: EntityManager, children: readonly Entity[], axis: UiDirection): DockSpan[] {
    return children.map(child => {
        const rect = entityManager.getComponent<UiRect>(child, UiRect);
        if (rect === undefined) return EMPTY_SPAN;
        const start = axis === "row" ? rect.x : rect.y;
        return {start, end: start + (axis === "row" ? rect.width : rect.height)};
    });
}
