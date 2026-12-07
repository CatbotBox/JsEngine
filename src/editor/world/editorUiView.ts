import type {Entity, World} from "../../engine/core";
import {ComponentType} from "../../engine/core/componentType";
import {untrackedComponentOf} from "../../engine/scene";
import {UiLayout} from "../../engine/ui/node/uiLayout";
import {UiOffset} from "../../engine/ui/node/uiOffset";
import {UiRect} from "../../engine/ui/node/uiRect";
import {UiSize} from "../../engine/ui/node/uiSize";
import {NO_PARENT_INDEX, UiTreeIndex} from "../../engine/ui/node/uiTreeIndex";
import type {EditorUiBox, EditorUiLayout, EditorUiNode, EditorUiPlacement, EditorUiViewInfo} from "../editorProtocol";
import {intersectedUiBox, uiNodesAt} from "../model/uiViewNodes";
import {UI_VIEW_ID} from "../project/dockPanelIds";
import {isSceneEntityHandle} from "./entityInspection";

export interface UiViewScreen {
    readonly width: number;
    readonly height: number;
}

const FREE: EditorUiPlacement = "free";
const FLOW: EditorUiPlacement = "flow";
const FIXED: EditorUiPlacement = "fixed";

function scaledBox(x: number, y: number, width: number, height: number, scale: number): EditorUiBox {
    return {x: x * scale, y: y * scale, width: width * scale, height: height * scale};
}

function layoutOf(layout: UiLayout, scale: number): EditorUiLayout {
    return {
        direction: layout.direction,
        paddingLeft: layout.paddingLeft * scale,
        paddingTop: layout.paddingTop * scale,
        paddingRight: layout.paddingRight * scale,
        paddingBottom: layout.paddingBottom * scale,
        gap: layout.gap * scale,
    };
}

export class EditorUiView {
    private readonly rectType = ComponentType.of(UiRect);
    private readonly layoutType = ComponentType.of(UiLayout);
    private readonly sizeType = ComponentType.of(UiSize);
    private readonly offsetType = ComponentType.of(UiOffset);

    public constructor(private readonly world: World) {
    }

    public nodes(): EditorUiNode[] {
        const index = this.world.resources.tryGet(UiTreeIndex);
        if (index === undefined) return [];
        const nodes: EditorUiNode[] = [];
        const roots = index.roots, scales = index.rootScales, subtreeEnd = index.subtreeEnd;
        for (let slot = 0; slot < roots.length; slot++) {
            const root = roots[slot], end = Math.min(subtreeEnd[root], index.count);
            for (let node = root; node < end; node++) {
                const described = this.nodeAt(index, node, scales[slot]);
                if (described !== undefined) nodes.push(described);
            }
        }
        return nodes;
    }

    public pick(x: number, y: number): Entity[] {
        return uiNodesAt(this.nodes(), {x, y});
    }

    public info(selection: readonly Entity[], screen: UiViewScreen, presentedFramesOrNone: number | undefined): EditorUiViewInfo {
        const nodes = this.nodes();
        const selected = new Set(selection);
        const parents = new Set<Entity>();
        for (const node of nodes) if (selected.has(node.entity) && node.parent !== null) parents.add(node.parent);
        const shown = nodes.filter(node => selected.has(node.entity) || parents.has(node.entity) || (node.parent !== null && (parents.has(node.parent) || selected.has(node.parent))));
        const info: EditorUiViewInfo = {view: UI_VIEW_ID, screenWidth: screen.width, screenHeight: screen.height, nodes: shown};
        return presentedFramesOrNone === undefined ? info : {...info, presentedFrames: presentedFramesOrNone};
    }

    private nodeAt(index: UiTreeIndex, node: number, rootScale: number): EditorUiNode | undefined {
        const world = this.world;
        const entity = index.entities[node];
        if (!isSceneEntityHandle(world, entity)) return undefined;
        const rect = untrackedComponentOf<UiRect>(world, entity, this.rectType);
        if (rect === undefined) return undefined;
        const parentIndex = index.parentIndex[node];
        const layout = untrackedComponentOf<UiLayout>(world, entity, this.layoutType);
        const size = untrackedComponentOf<UiSize>(world, entity, this.sizeType);
        const offset = untrackedComponentOf<UiOffset>(world, entity, this.offsetType);
        const box = scaledBox(rect.x, rect.y, rect.width, rect.height, rootScale);
        const clip = scaledBox(rect.clipLeft, rect.clipTop, rect.clipRight - rect.clipLeft, rect.clipBottom - rect.clipTop, rootScale);
        const isRoot = parentIndex === NO_PARENT_INDEX;
        return {
            entity,
            parent: isRoot ? null : index.entities[parentIndex],
            rect: box,
            visible: intersectedUiBox(box, clip),
            rootScale,
            placement: offset !== undefined ? FREE : isRoot ? FIXED : FLOW,
            ...(layout === undefined ? {} : {layout: layoutOf(layout, rootScale)}),
            ...(size === undefined ? {} : {size: {widthMode: size.widthMode, width: size.width, heightMode: size.heightMode, height: size.height}}),
            ...(offset === undefined ? {} : {offset: {x: offset.x, y: offset.y, anchorX: offset.anchorX, anchorY: offset.anchorY}}),
        };
    }
}
