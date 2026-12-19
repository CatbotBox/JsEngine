import {PointerButton} from "../../../engine/input/pointerButton";
import type {SceneViewModifiers} from "../sceneViewGestures";
import {beyondSlop, marqueeSelection, movedPositions, pinTargetOf, startPositions} from "./blueprintCanvasGestures";
import type {BlueprintClickMode, BlueprintGesture} from "./blueprintCanvasGestures";
import type {BlueprintEditor} from "./blueprintEditor";
import {BlueprintCanvasZoom} from "./blueprintCanvasZoom";
import type {BlueprintZoomHost} from "./blueprintCanvasZoom";
import {openCalledFunction} from "./blueprintFunctionActions";
import {rectBetween} from "./blueprintGeometry";
import type {BlueprintPoint, BlueprintPolyline, BlueprintRect} from "./blueprintGeometry";
import {connect, disconnect} from "./blueprintGraphActions";
import {linksOf, pinEndOf, sameEnd} from "./blueprintGraphJson";
import {hitAt, nodesInRect} from "./blueprintHits";
import type {BlueprintHitReach} from "./blueprintHits";
import {pinLayoutOf} from "./blueprintLayout";
import {editableLiteralOf, toggleLiteral} from "./blueprintLiteralEdits";
import type {BlueprintEditableLiteral, BlueprintLiteralTarget} from "./blueprintLiteralEdits";
import {linksInto} from "./blueprintLinkEdits";
import {withNodePositions} from "./blueprintNodeEdits";
import {checkConnection} from "./blueprintPinRules";
import type {BlueprintConnectionCheck, BlueprintPinTarget} from "./blueprintPinRules";
import {isNodeSelected, linkSelection, NO_BLUEPRINT_SELECTION, nodeSelection, toggledNode} from "./blueprintSelection";
import {deleteSelection, pasteText} from "./blueprintSelectionActions";
import {isSettingTarget, pickableSettingOf, sameFieldTarget} from "./blueprintSettingPicks";
import type {BlueprintNodeFieldTarget, BlueprintPickableSetting, BlueprintSettingTarget} from "./blueprintSettingPicks";
import type {BlueprintView} from "./blueprintView";
import {WIRE_DRAW_SAMPLES, wirePoints} from "./blueprintWires";

export interface BlueprintPaletteRequest {
    readonly at: BlueprintPoint;
    readonly target: BlueprintPinTarget | undefined;
}

export interface BlueprintCanvasHost extends BlueprintZoomHost {
    readonly reach: BlueprintHitReach;
    readonly clickSlop: number;

    nowMs(): number;

    openPalette(request: BlueprintPaletteRequest): void;
}

export interface BlueprintPendingWire {
    readonly from: BlueprintPinTarget;
    readonly points: BlueprintPolyline;
}

type WireDrop = {readonly kind: "pin", readonly check: BlueprintConnectionCheck} | {readonly kind: "empty"} | {readonly kind: "elsewhere"};
type WireGesture = Extract<BlueprintGesture, {kind: "wire"}>;
type PressGesture = Extract<BlueprintGesture, {kind: "press"}>;

interface NodeClick {
    readonly nodeId: string;
    readonly atMs: number;
}

export const MOVE_NODES_LABEL = "Move Nodes";

const MOVE_PREFIX = "blueprint.move:";
const DETACH_PREFIX = "blueprint.detach:";
const CANCEL_KEY = "Escape";
const DELETE_KEYS: ReadonlySet<string> = new Set(["Delete", "Backspace"]);
const DROPPED_ELSEWHERE: WireDrop = {kind: "elsewhere"};
const DROPPED_ON_EMPTY: WireDrop = {kind: "empty"};
const DOUBLE_CLICK_INTERVAL_MS = 500;

let nextGesture = 1;

export class BlueprintCanvasController {
    private gesture: BlueprintGesture | undefined;
    private pointer: BlueprintPoint | undefined;
    private shownStatus: string | undefined;
    private lastClick: NodeClick | undefined;
    private editedField: BlueprintNodeFieldTarget | undefined;
    public readonly zoom: BlueprintCanvasZoom;

    public constructor(public readonly editor: BlueprintEditor, public readonly view: BlueprintView, private readonly host: BlueprintCanvasHost) {
        this.zoom = new BlueprintCanvasZoom(view, host);
    }

    public get busy(): boolean {
        return this.gesture !== undefined;
    }

    public get status(): string | undefined {
        return this.shownStatus;
    }

    public get pendingWire(): BlueprintPendingWire | undefined {
        const gesture = this.gesture, layout = this.editor.layout, pointer = this.pointer;
        if (gesture?.kind !== "wire" || layout === undefined || pointer === undefined) return undefined;
        const from = gesture.from;
        const anchor = pinLayoutOf(layout.byId.get(from.end.nodeId), from.end.pin, from.pin.direction)?.anchor;
        if (anchor === undefined) return undefined;
        const end = this.view.toGraph(pointer);
        return {from, points: from.pin.direction === "out" ? wirePoints(anchor, end, WIRE_DRAW_SAMPLES) : wirePoints(end, anchor, WIRE_DRAW_SAMPLES)};
    }

    public get literal(): BlueprintEditableLiteral | undefined {
        const editable = this.editedEditable();
        return editable?.control === "text" ? editable : undefined;
    }

    public get pickedLiteral(): BlueprintEditableLiteral | undefined {
        const editable = this.editedEditable();
        return editable?.control === "pick" ? editable : undefined;
    }

    public get pickedSetting(): BlueprintPickableSetting | undefined {
        const target = this.editedField;
        return target !== undefined && isSettingTarget(target) ? pickableSettingOf(this.editor, target) : undefined;
    }

    public get marquee(): BlueprintRect | undefined {
        const gesture = this.gesture, pointer = this.pointer;
        return gesture?.kind === "marquee" && pointer !== undefined ? rectBetween(gesture.corner, this.view.toGraph(pointer)) : undefined;
    }

    public pointerDown(point: BlueprintPoint, button: PointerButton, modifiers: SceneViewModifiers, fieldOrNone?: BlueprintNodeFieldTarget): void {
        this.pointer = point;
        if (this.gesture !== undefined) return;
        this.shownStatus = undefined;
        if (button === PointerButton.Middle || button === PointerButton.Right) {
            this.gesture = {kind: "pan", start: point, button, last: point, moved: false};
            return;
        }
        const layout = this.editor.layout;
        if (button !== PointerButton.Left || layout === undefined) return;
        const hit = hitAt(layout, this.view.toGraph(point), this.view.scale, this.host.reach);
        if (hit.kind === "pin") {
            this.gesture = {kind: "pinPress", start: point, target: {end: hit.pin.end, pin: hit.pin.pin}};
            return;
        }
        const mode: BlueprintClickMode = modifiers.shift ? "extend" : "replace";
        const wasSelected = hit.kind === "node" && isNodeSelected(this.editor.selection, hit.node.id);
        if (hit.kind === "node" && mode === "replace" && !wasSelected) this.editor.select(nodeSelection([hit.node.id]));
        this.gesture = {kind: "press", start: point, hit, mode, wasSelected, field: hit.kind === "node" ? fieldOrNone : undefined};
    }

    public pointerMove(point: BlueprintPoint): void {
        this.pointer = point;
        const gesture = this.gesture;
        if (gesture === undefined) return;
        if (gesture.kind === "pan") {
            this.view.panBy(point.x - gesture.last.x, point.y - gesture.last.y);
            gesture.last = point;
            gesture.moved ||= beyondSlop(gesture.start, point, this.host.clickSlop);
        } else if (gesture.kind === "press" || gesture.kind === "pinPress") {
            if (!beyondSlop(gesture.start, point, this.host.clickSlop)) return;
            if (gesture.kind === "press") this.startDrag(gesture);
            else this.startWire(gesture.target);
            this.pointerMove(point);
        } else if (gesture.kind === "move") {
            const at = this.view.toGraph(point);
            const moved = movedPositions(gesture.positions, at.x - gesture.grab.x, at.y - gesture.grab.y);
            this.editor.apply(MOVE_NODES_LABEL, state => withNodePositions(state, moved), gesture.key);
        } else if (gesture.kind === "marquee") {
            const layout = this.editor.layout, rect = this.marquee;
            if (layout !== undefined && rect !== undefined) this.editor.select(marqueeSelection(gesture.base, gesture.mode, nodesInRect(layout, rect)));
        } else {
            const drop = this.dropAt(gesture, point);
            this.shownStatus = drop.kind === "pin" && drop.check.kind === "refused" ? drop.check.reason : undefined;
        }
    }

    public pointerUp(point: BlueprintPoint): void {
        this.pointerMove(point);
        const gesture = this.gesture;
        this.gesture = undefined;
        if (gesture?.kind === "press") this.click(gesture);
        else if (gesture?.kind === "move") this.editor.endGesture(gesture.key);
        else if (gesture?.kind === "wire") this.dropWire(gesture, point);
        else if (gesture?.kind === "pan" && !gesture.moved && gesture.button === PointerButton.Right) this.host.openPalette({at: this.view.toGraph(point), target: undefined});
    }

    public closeField(target: BlueprintNodeFieldTarget): void {
        if (sameFieldTarget(this.editedField, target)) this.editedField = undefined;
    }

    public pointerLeave(): void {
        if (this.gesture === undefined) this.pointer = undefined;
    }

    public cancel(): void {
        const gesture = this.gesture;
        this.gesture = undefined;
        const key = gesture?.kind === "move" || gesture?.kind === "wire" ? gesture.key : undefined;
        if (key !== undefined) this.editor.endGesture(key);
    }

    public keyDown(key: string): boolean {
        if (key === CANCEL_KEY) {
            const cancelled = this.gesture !== undefined;
            this.cancel();
            return cancelled;
        }
        return DELETE_KEYS.has(key) && this.gesture === undefined && deleteSelection(this.editor);
    }

    public frame(): void {
        const layout = this.editor.layout;
        if (layout === undefined) return;
        const selected = layout.nodes.filter(node => isNodeSelected(this.editor.selection, node.id));
        this.view.frame((selected.length > 0 ? selected : layout.nodes).map(node => node.rect), this.host.viewSize());
    }

    public frameAll(): void {
        this.zoom.fit(this.editor.layout?.nodes.map(node => node.rect) ?? []);
    }

    public placementPoint(): BlueprintPoint {
        return this.pointer === undefined ? this.view.centreOf(this.host.viewSize()) : this.view.toGraph(this.pointer);
    }

    public openPalette(): void {
        this.host.openPalette({at: this.placementPoint(), target: undefined});
    }

    public paste(text: string): boolean {
        return pasteText(this.editor, text, this.placementPoint());
    }

    private startDrag(press: PressGesture): void {
        const layout = this.editor.layout;
        if (press.hit.kind === "node" && press.mode === "replace" && layout !== undefined) {
            this.gesture = {kind: "move", grab: this.view.toGraph(press.start), positions: startPositions(layout, this.editor.selection.nodes), key: `${MOVE_PREFIX}${nextGesture++}`};
        } else {
            this.gesture = {kind: "marquee", corner: this.view.toGraph(press.start), mode: press.mode, base: this.editor.selection};
        }
    }

    private startWire(target: BlueprintPinTarget): void {
        const state = this.editor.state, layout = this.editor.layout;
        const detached = target.pin.direction === "in" && state !== undefined ? linksInto(state, target.end).at(-1) : undefined;
        const source = detached === undefined || layout === undefined ? undefined : pinTargetOf(layout, pinEndOf(detached[0]), "out");
        if (detached === undefined || source === undefined) {
            this.gesture = {kind: "wire", from: target, key: undefined};
            return;
        }
        const key = `${DETACH_PREFIX}${nextGesture++}`;
        disconnect(this.editor, detached, key);
        this.gesture = {kind: "wire", from: source, key};
    }

    private dropAt(wire: WireGesture, point: BlueprintPoint): WireDrop {
        const layout = this.editor.layout, state = this.editor.state;
        if (layout === undefined || state === undefined) return DROPPED_ELSEWHERE;
        const hit = hitAt(layout, this.view.toGraph(point), this.view.scale, this.host.reach);
        if (hit.kind === "empty") return DROPPED_ON_EMPTY;
        if (hit.kind !== "pin" || sameEnd(hit.pin.end, wire.from.end)) return DROPPED_ELSEWHERE;
        return {kind: "pin", check: checkConnection(wire.from, {end: hit.pin.end, pin: hit.pin.pin}, linksOf(state))};
    }

    private dropWire(wire: WireGesture, point: BlueprintPoint): void {
        const drop = this.dropAt(wire, point);
        if (drop.kind === "pin" && drop.check.kind === "accepted") connect(this.editor, drop.check.connection, wire.key);
        else if (drop.kind === "pin" && drop.check.kind === "refused") this.shownStatus = drop.check.reason;
        else if (drop.kind === "empty") this.host.openPalette({at: this.view.toGraph(point), target: wire.from});
        if (wire.key !== undefined) this.editor.endGesture(wire.key);
    }

    private click(press: PressGesture): void {
        const hit = press.hit, selection = this.editor.selection;
        if (hit.kind === "node" && press.mode === "extend") this.editor.select(toggledNode(selection, hit.node.id));
        else if (hit.kind === "node" && press.wasSelected) this.editor.select(nodeSelection([hit.node.id]));
        else if (hit.kind === "wire") this.editor.select(linkSelection(hit.wire.link));
        else if (hit.kind === "empty" && press.mode === "replace") this.editor.select(NO_BLUEPRINT_SELECTION);
        if (hit.kind === "node" && press.mode === "replace" && !this.clickedField(press.field)) this.clickedNode(hit.node.id);
    }

    private editedEditable(): BlueprintEditableLiteral | undefined {
        const target = this.editedField;
        return target === undefined || isSettingTarget(target) ? undefined : editableLiteralOf(this.editor, target);
    }

    private clickedField(targetOrNone: BlueprintNodeFieldTarget | undefined): boolean {
        if (targetOrNone === undefined) return false;
        return isSettingTarget(targetOrNone) ? this.clickedSetting(targetOrNone) : this.clickedLiteral(targetOrNone);
    }

    private clickedSetting(target: BlueprintSettingTarget): boolean {
        if (pickableSettingOf(this.editor, target) === undefined) return false;
        this.editedField = target;
        return true;
    }

    private clickedLiteral(target: BlueprintLiteralTarget): boolean {
        const editable = editableLiteralOf(this.editor, target);
        if (editable === undefined) return false;
        if (editable.control === "toggle") toggleLiteral(this.editor, editable.target);
        else this.editedField = editable.target;
        return true;
    }

    private clickedNode(nodeId: string): void {
        const now = this.host.nowMs(), last = this.lastClick;
        const repeated = last !== undefined && last.nodeId === nodeId && now - last.atMs <= DOUBLE_CLICK_INTERVAL_MS;
        this.lastClick = repeated ? undefined : {nodeId, atMs: now};
        if (repeated) openCalledFunction(this.editor, nodeId);
    }
}
