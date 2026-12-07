import type {Entity} from "../../engine/core";
import type {EditorFrameInfo, EditorUiBox, EditorUiNode, EditorUiViewInfo} from "../editorProtocol";
import {isUiViewId} from "../project/dockPanelIds";
import type {ScreenPoint} from "./viewProjection";

export const EMPTY_UI_BOX: EditorUiBox = {x: 0, y: 0, width: 0, height: 0};

export function isUiViewInfo(info: EditorFrameInfo): info is EditorUiViewInfo {
    return isUiViewId(info.view);
}

export function uiBoxContains(box: EditorUiBox, point: ScreenPoint): boolean {
    return point.x >= box.x && point.x < box.x + box.width && point.y >= box.y && point.y < box.y + box.height;
}

export function intersectedUiBox(a: EditorUiBox, b: EditorUiBox): EditorUiBox {
    const left = Math.max(a.x, b.x), top = Math.max(a.y, b.y);
    const right = Math.min(a.x + a.width, b.x + b.width), bottom = Math.min(a.y + a.height, b.y + b.height);
    return right > left && bottom > top ? {x: left, y: top, width: right - left, height: bottom - top} : EMPTY_UI_BOX;
}

export function uiNodesAt(nodesInDrawOrder: readonly EditorUiNode[], point: ScreenPoint): Entity[] {
    const hits: Entity[] = [];
    for (let index = nodesInDrawOrder.length - 1; index >= 0; index--) {
        const node = nodesInDrawOrder[index];
        if (uiBoxContains(node.visible, point)) hits.push(node.entity);
    }
    return hits;
}

export function uiNodeOf(nodes: readonly EditorUiNode[], entity: Entity): EditorUiNode | undefined {
    return nodes.find(node => node.entity === entity);
}

export function uiChildrenOf(nodes: readonly EditorUiNode[], parent: Entity): EditorUiNode[] {
    return nodes.filter(node => node.parent === parent);
}
