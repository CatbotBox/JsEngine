import type {Entity} from "../../engine/core";
import {PointerButton} from "../../engine/input/pointerButton";
import {HALF} from "../../engine/math/units";
import type {SceneJsonObject, SceneJsonValue} from "../../engine/scene";
import type {EditorUiBox, EditorUiNode, EditorUiOffset, EditorUiViewInfo} from "../editorProtocol";
import type {EditorWorkspace} from "./editorWorkspace";
import {MAX_SELECTION_BOUNDS} from "./editorWorkspace";
import {LatestOnly} from "./latestOnly";
import type {SceneViewModifiers} from "./sceneViewGestures";
import {applyScenePick} from "./sceneViewPicking";
import type {SceneClick, ScenePickCycle} from "./sceneViewPicking";
import {HOLDS_NO_ENTITIES} from "./undoStack";
import type {FieldChange} from "./undoStack";
import {laidOutExtentOf, movedOffset, reorderMoves, reorderTargetAt, resizedNode} from "./uiViewEdits";
import type {UiExtent, UiReorderTarget, UiResizeStart} from "./uiViewEdits";
import {contentBoxOf, flowChildrenOf, gapBandsOf, paddingBandsOf, resizeHandleAt, resizeHandlesOf} from "./uiViewGeometry";
import type {UiResizeHandle} from "./uiViewGeometry";
import {uiBoxContains, uiNodeOf} from "./uiViewNodes";
import {fittingZoom, isSizedExtent, overlayBoxOf, overlayPointAt, pannedBy, screenPlacementOf, screenUnitsOf, UNZOOMED_PAN, unitDeltaOf, unitsAt, zoomedAbout} from "./uiViewPlacement";
import type {UiScreenPlacement, UiScreenUnits, UiViewExtent, UiViewPan} from "./uiViewPlacement";
import type {UiViewZoomAction} from "./uiViewZoom";
import type {ScreenPoint, ScreenSegment} from "./viewProjection";

export interface UiViewMetrics {
    readonly handleReach: number;
    readonly clickSlop: number;
}

export interface UiViewHost {
    readonly metrics: UiViewMetrics;

    panel(): UiViewExtent | undefined;

    frame(): UiViewExtent | undefined;

    zoomAfter(zoom: number, notches: number): number;

    initialZoom(fitting: number): number;

    zoomFitting(fitting: number): number;

    nowMs(): number;

    infoShown?(info: EditorUiViewInfo): void;
}

export interface UiViewSelectionShape {
    readonly entity: Entity;
    readonly rect: EditorUiBox;
    readonly primary: boolean;
}

export interface UiViewGuides {
    readonly content: EditorUiBox;
    readonly padding: readonly EditorUiBox[];
    readonly gaps: readonly EditorUiBox[];
}

export interface UiViewOverlay {
    readonly placement: UiScreenPlacement;
    readonly selected: readonly UiViewSelectionShape[];
    readonly parent: UiViewGuides | undefined;
    readonly own: UiViewGuides | undefined;
    readonly handles: readonly UiResizeHandle[];
    readonly highlighted: UiResizeHandle | undefined;
    readonly dropIndicator: ScreenSegment | undefined;
}

type UiDragKind = "move" | "reorder" | "none";

type UiGesture =
    | {readonly kind: "pending", readonly click: SceneClick, readonly drag: UiDragKind, readonly node: EditorUiNode | undefined}
    | {readonly kind: "pan", last: ScreenPoint}
    | {readonly kind: "edit", readonly edit: UiNodeEdit}
    | {readonly kind: "reorder", readonly node: EditorUiNode, readonly siblings: readonly EditorUiNode[], readonly parent: EditorUiNode, target: UiReorderTarget | undefined};

export const UI_VIEW_FALLBACK_MS = 1_000;
export const UI_OFFSET_TYPE = "UiOffset";
export const UI_SIZE_TYPE = "UiSize";
export const MOVE_LABEL = "Move UI Node";
export const RESIZE_LABEL = "Resize UI Node";

const FIXED_MODE = "fixed";
const DRAG_NONE: UiDragKind = "none";
const NOTCH_IN = 1;
const NOTCH_OUT = -1;
const NO_HANDLES: readonly UiResizeHandle[] = [];
const COALESCE_PREFIX = "uiView:";
const NOT_FOR_ENTITY_PICK = false;

let nextEditId = 1;

function change(entity: Entity, typeName: string, key: string, before: SceneJsonValue, after: SceneJsonValue): FieldChange {
    return {entity, typeName, key, before, after, entityShape: HOLDS_NO_ENTITIES};
}

function dragKindOf(node: EditorUiNode): UiDragKind {
    if (node.placement === "free" && node.offset !== undefined) return "move";
    if (node.placement === "flow" && node.parent !== null) return "reorder";
    return DRAG_NONE;
}

function guidesOf(node: EditorUiNode, nodes: readonly EditorUiNode[], units: UiScreenUnits): UiViewGuides | undefined {
    const layout = node.layout;
    if (layout === undefined) return undefined;
    return {
        content: overlayBoxOf(units, contentBoxOf(node.rect, layout)),
        padding: paddingBandsOf(node.rect, layout).map(band => overlayBoxOf(units, band)),
        gaps: gapBandsOf(node, flowChildrenOf(nodes, node.entity)).map(gap => overlayBoxOf(units, gap.box)),
    };
}

function overlaySegmentOf(units: UiScreenUnits, segment: ScreenSegment): ScreenSegment {
    return {from: overlayPointAt(units, segment.from), to: overlayPointAt(units, segment.to)};
}

class UiNodeEdit {
    private readonly key = `${COALESCE_PREFIX}${nextEditId++}`;
    private readonly sender = new LatestOnly();
    private sentValues: readonly SceneJsonValue[] | undefined;
    private readonly prepared: Promise<boolean>;
    private released = false;

    public constructor(private readonly workspace: EditorWorkspace, private readonly label: string, public readonly start: ScreenPoint, public readonly units: UiScreenUnits,
        private readonly entity: Entity, missingSize: UiExtent | undefined, private readonly changesAt: (delta: ScreenPoint) => FieldChange[]) {
        this.prepared = missingSize === undefined ? Promise.resolve(true) : this.addSize(missingSize);
    }

    public update(point: ScreenPoint): void {
        const changes = this.changesAt(unitDeltaOf(this.units, this.start, point));
        const values = changes.map(candidate => candidate.after);
        const sent = this.sentValues;
        const unchanged = sent === undefined
            ? changes.every(candidate => candidate.after === candidate.before)
            : values.length === sent.length && values.every((value, index) => value === sent[index]);
        if (unchanged) return;
        this.sentValues = values;
        void this.prepared.then(ready => {
            if (ready) this.sender.run(() => this.workspace.setFields(changes, this.label, this.key));
        });
    }

    public finish(): void {
        if (this.released) return;
        this.released = true;
        void this.prepared.then(() => this.sender.whenDrained(() => this.workspace.endGesture(this.key)));
    }

    private async addSize(size: UiExtent): Promise<boolean> {
        const values: SceneJsonObject = {widthMode: FIXED_MODE, width: size.width, heightMode: FIXED_MODE, height: size.height};
        try {
            await this.workspace.addComponent([this.entity], UI_SIZE_TYPE, values, this.key);
            return true;
        } catch (error) {
            this.workspace.reportError(error);
            return false;
        }
    }
}

export class UiViewController {
    private pan: UiViewPan = UNZOOMED_PAN;
    private panChosen = false;
    private shownInfo: EditorUiViewInfo | undefined;
    private lastInfoMs = Number.NEGATIVE_INFINITY;
    private requestInFlight = false;
    private gesture: UiGesture | undefined;
    private hovered: UiResizeHandle | undefined;
    private pickCycle: ScenePickCycle | undefined;
    private disposed = false;
    private readonly stops: (() => void)[] = [];

    public constructor(private readonly workspace: EditorWorkspace, private readonly host: UiViewHost) {
        this.stops.push(
            workspace.onUiFrame(info => this.adopt(info)),
            workspace.on("sceneLoaded", () => {
                this.pickCycle = undefined;
            }),
        );
    }

    public get active(): boolean {
        return !this.workspace.closed;
    }

    public get busy(): boolean {
        return this.gesture !== undefined;
    }

    public dispose(): void {
        this.disposed = true;
        for (const stop of this.stops.splice(0)) stop();
    }

    public placement(): UiScreenPlacement | undefined {
        const panel = this.host.panel(), frame = this.host.frame();
        if (!isSizedExtent(panel) || !isSizedExtent(frame)) return undefined;
        if (!this.panChosen) {
            this.panChosen = true;
            this.pan = {...UNZOOMED_PAN, zoom: this.host.initialZoom(fittingZoom(panel, frame))};
        }
        return screenPlacementOf(panel, frame, this.pan);
    }

    public get zoom(): number {
        return this.pan.zoom;
    }

    public resetView(): void {
        this.panChosen = false;
    }

    public zoomBy(action: UiViewZoomAction): void {
        const panel = this.host.panel(), frame = this.host.frame();
        if (!isSizedExtent(panel) || !isSizedExtent(frame)) return;
        switch (action) {
            case "in":
            case "out":
                this.wheel(action === "in" ? NOTCH_IN : NOTCH_OUT, {x: panel.width * HALF, y: panel.height * HALF});
                return;
            case "actual":
                this.panChosen = true;
                this.pan = UNZOOMED_PAN;
                return;
            case "fit":
                this.panChosen = true;
                this.pan = {...UNZOOMED_PAN, zoom: this.host.zoomFitting(fittingZoom(panel, frame))};
        }
    }

    public tick(): void {
        if (!this.active || this.requestInFlight || this.host.nowMs() - this.lastInfoMs < UI_VIEW_FALLBACK_MS) return;
        this.requestInFlight = true;
        this.lastInfoMs = this.host.nowMs();
        this.workspace.request({op: "getUiViewInfo", entities: this.workspace.selection.slice(0, MAX_SELECTION_BOUNDS)}).then(info => {
            this.requestInFlight = false;
            if (!this.disposed) this.adopt(info);
        }, () => {
            this.requestInFlight = false;
        });
    }

    public overlay(): UiViewOverlay | undefined {
        const placement = this.placement(), units = this.units(placement), info = this.shownInfo;
        if (placement === undefined || units === undefined || info === undefined) return undefined;
        const selection = this.workspace.selection, primary = this.workspace.primary;
        const selected = info.nodes.filter(node => selection.includes(node.entity)).map(node => ({entity: node.entity, rect: overlayBoxOf(units, node.rect), primary: node.entity === primary}));
        const primaryNode = primary === undefined ? undefined : uiNodeOf(info.nodes, primary);
        const parentNode = primaryNode?.parent === null || primaryNode === undefined ? undefined : uiNodeOf(info.nodes, primaryNode.parent);
        const gesture = this.gesture;
        return {
            placement,
            selected,
            parent: parentNode === undefined ? undefined : guidesOf(parentNode, info.nodes, units),
            own: primaryNode === undefined ? undefined : guidesOf(primaryNode, info.nodes, units),
            handles: this.handlesOf(primaryNode, units),
            highlighted: gesture?.kind === "edit" ? undefined : this.hovered,
            dropIndicator: gesture?.kind === "reorder" && gesture.target !== undefined && reorderMoves(gesture.siblings, gesture.node.entity, gesture.target) ? overlaySegmentOf(units, gesture.target.indicator) : undefined,
        };
    }

    public pointerDown(point: ScreenPoint, button: PointerButton, modifiers: SceneViewModifiers): void {
        if (!this.active) return;
        this.placement();
        if (button === PointerButton.Middle || button === PointerButton.Right) {
            this.gesture = {kind: "pan", last: point};
            return;
        }
        if (button !== PointerButton.Left) return;
        if (this.workspace.pickingEntity) {
            this.gesture = {kind: "pending", click: {start: point, toggle: false, add: false, forEntityPick: true}, drag: DRAG_NONE, node: undefined};
            return;
        }
        if (this.workspace.tool === "hand") {
            this.gesture = {kind: "pan", last: point};
            return;
        }
        const units = this.units(this.placement());
        const handle = units === undefined ? undefined : this.handleAt(point, units);
        if (handle !== undefined && units !== undefined && this.startResize(handle, point, units)) return;
        const node = units === undefined ? undefined : this.selectedNodeAt(unitsAt(units, point));
        this.gesture = {
            kind: "pending",
            click: {start: point, toggle: modifiers.command, add: modifiers.shift, forEntityPick: NOT_FOR_ENTITY_PICK},
            drag: node === undefined || modifiers.command || modifiers.shift ? DRAG_NONE : dragKindOf(node),
            node,
        };
    }

    public pointerMove(point: ScreenPoint): void {
        const gesture = this.gesture;
        if (gesture === undefined) {
            const units = this.units(this.placement());
            this.hovered = units === undefined || this.workspace.tool === "hand" ? undefined : this.handleAt(point, units);
            return;
        }
        switch (gesture.kind) {
            case "pan":
                this.pan = pannedBy(this.pan, point.x - gesture.last.x, point.y - gesture.last.y);
                gesture.last = point;
                return;
            case "edit":
                gesture.edit.update(point);
                return;
            case "reorder": {
                const units = this.units(this.placement());
                const layout = gesture.parent.layout;
                if (units !== undefined && layout !== undefined) gesture.target = reorderTargetAt(gesture.siblings, gesture.node.entity, layout.direction, contentBoxOf(gesture.parent.rect, layout), unitsAt(units, point));
                return;
            }
            case "pending":
                this.dragFromPending(gesture, point);
                return;
        }
    }

    public pointerUp(cancelled: boolean): void {
        const gesture = this.gesture;
        this.gesture = undefined;
        if (gesture === undefined) return;
        if (gesture.kind === "pending" && !cancelled) void this.pick(gesture.click);
        else if (gesture.kind === "edit") gesture.edit.finish();
        else if (gesture.kind === "reorder" && !cancelled) this.reorder(gesture);
    }

    public wheel(notches: number, point: ScreenPoint): void {
        const panel = this.host.panel(), frame = this.host.frame();
        if (!this.active || !isSizedExtent(panel) || !isSizedExtent(frame)) return;
        this.placement();
        const zoom = this.host.zoomAfter(this.pan.zoom, notches);
        if (zoom !== this.pan.zoom) this.pan = zoomedAbout(this.pan, panel, frame, point, zoom);
    }

    public cancel(): void {
        const gesture = this.gesture;
        this.gesture = undefined;
        if (gesture?.kind === "edit") gesture.edit.finish();
    }

    private adopt(info: EditorUiViewInfo): void {
        if (this.disposed) return;
        this.shownInfo = info;
        this.lastInfoMs = this.host.nowMs();
        this.host.infoShown?.(info);
    }

    private units(placement: UiScreenPlacement | undefined): UiScreenUnits | undefined {
        const info = this.shownInfo;
        return placement === undefined || info === undefined ? undefined : screenUnitsOf(placement, {width: info.screenWidth, height: info.screenHeight});
    }

    private handlesOf(node: EditorUiNode | undefined, units: UiScreenUnits): readonly UiResizeHandle[] {
        if (node === undefined || this.workspace.selection.length !== 1) return NO_HANDLES;
        return resizeHandlesOf(overlayBoxOf(units, node.rect));
    }

    private handleAt(point: ScreenPoint, units: UiScreenUnits): UiResizeHandle | undefined {
        const primary = this.workspace.primary;
        const node = primary === undefined || this.shownInfo === undefined ? undefined : uiNodeOf(this.shownInfo.nodes, primary);
        return resizeHandleAt(this.handlesOf(node, units), point, this.host.metrics.handleReach);
    }

    private selectedNodeAt(point: ScreenPoint): EditorUiNode | undefined {
        const info = this.shownInfo;
        if (info === undefined) return undefined;
        const selection = this.workspace.selection;
        for (let index = info.nodes.length - 1; index >= 0; index--) {
            const node = info.nodes[index];
            if (selection.includes(node.entity) && uiBoxContains(node.visible, point)) return node;
        }
        return undefined;
    }

    private dragFromPending(gesture: Extract<UiGesture, {kind: "pending"}>, point: ScreenPoint): void {
        const start = gesture.click.start;
        if (Math.hypot(point.x - start.x, point.y - start.y) < this.host.metrics.clickSlop) return;
        const node = gesture.node;
        if (gesture.drag === DRAG_NONE || node === undefined) {
            this.gesture = undefined;
            return;
        }
        const units = this.units(this.placement());
        if (units === undefined || this.workspace.refusedForGuest()) {
            this.gesture = undefined;
            return;
        }
        const offset = node.offset;
        if (gesture.drag === "move" && offset !== undefined) {
            this.startMove(node, offset, start, units);
            this.pointerMove(point);
            return;
        }
        const nodes = this.shownInfo?.nodes ?? [];
        const parent = node.parent === null ? undefined : uiNodeOf(nodes, node.parent);
        if (gesture.drag !== "reorder" || parent === undefined || parent.layout === undefined) {
            this.gesture = undefined;
            return;
        }
        this.gesture = {kind: "reorder", node, parent, siblings: flowChildrenOf(nodes, parent.entity), target: undefined};
        this.pointerMove(point);
    }

    private startMove(node: EditorUiNode, offset: EditorUiOffset, start: ScreenPoint, units: UiScreenUnits): void {
        const edit = new UiNodeEdit(this.workspace, MOVE_LABEL, start, units, node.entity, undefined, delta => {
            const moved = movedOffset(offset, delta, node.rootScale);
            return [change(node.entity, UI_OFFSET_TYPE, "x", offset.x, moved.x), change(node.entity, UI_OFFSET_TYPE, "y", offset.y, moved.y)];
        });
        this.gesture = {kind: "edit", edit};
    }

    private startResize(handle: UiResizeHandle, point: ScreenPoint, units: UiScreenUnits): boolean {
        const primary = this.workspace.primary, info = this.shownInfo;
        const node = primary === undefined || info === undefined ? undefined : uiNodeOf(info.nodes, primary);
        if (node === undefined || this.workspace.refusedForGuest()) return false;
        const laidOut = laidOutExtentOf(node);
        const size = node.size;
        const startSize: UiExtent = {
            width: size?.widthMode === FIXED_MODE ? size.width : Math.round(laidOut.width),
            height: size?.heightMode === FIXED_MODE ? size.height : Math.round(laidOut.height),
        };
        const start: UiResizeStart = {horizontal: handle.horizontal, vertical: handle.vertical, size: startSize, offset: node.offset, rootScale: node.rootScale};
        const widthModeBefore = size?.widthMode ?? FIXED_MODE, heightModeBefore = size?.heightMode ?? FIXED_MODE;
        const edit = new UiNodeEdit(this.workspace, RESIZE_LABEL, point, units, node.entity, size === undefined ? startSize : undefined, delta => {
            const resized = resizedNode(start, delta);
            const changes: FieldChange[] = [];
            if (handle.horizontal !== "none") {
                if (widthModeBefore !== FIXED_MODE) changes.push(change(node.entity, UI_SIZE_TYPE, "widthMode", widthModeBefore, FIXED_MODE));
                changes.push(change(node.entity, UI_SIZE_TYPE, "width", size?.width ?? startSize.width, resized.size.width));
            }
            if (handle.vertical !== "none") {
                if (heightModeBefore !== FIXED_MODE) changes.push(change(node.entity, UI_SIZE_TYPE, "heightMode", heightModeBefore, FIXED_MODE));
                changes.push(change(node.entity, UI_SIZE_TYPE, "height", size?.height ?? startSize.height, resized.size.height));
            }
            return [...changes, ...this.offsetChanges(node.entity, node.offset, resized.offset)];
        });
        this.gesture = {kind: "edit", edit};
        return true;
    }

    private offsetChanges(entity: Entity, before: EditorUiOffset | undefined, after: EditorUiOffset | undefined): FieldChange[] {
        if (before === undefined || after === undefined) return [];
        return [change(entity, UI_OFFSET_TYPE, "x", before.x, after.x), change(entity, UI_OFFSET_TYPE, "y", before.y, after.y)];
    }

    private reorder(gesture: Extract<UiGesture, {kind: "reorder"}>): void {
        const target = gesture.target;
        if (target === undefined || !reorderMoves(gesture.siblings, gesture.node.entity, target)) return;
        void this.workspace.reparent([gesture.node.entity], {parent: gesture.parent.entity, before: target.before});
    }

    private async pick(click: SceneClick): Promise<void> {
        const units = this.units(this.placement());
        if (units === undefined) return;
        const point = unitsAt(units, click.start);
        try {
            const {entities} = await this.workspace.request({op: "pickUiNodes", x: point.x, y: point.y});
            if (!this.disposed) this.pickCycle = applyScenePick(this.workspace, entities, click, this.pickCycle, this.host.metrics.clickSlop);
        } catch (error) {
            this.workspace.reportError(error);
        }
    }
}
