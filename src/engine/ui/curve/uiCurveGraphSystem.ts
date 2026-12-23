import {NULL_ENTITY, Unchanged} from "../../core";
import type {Entity, System, SystemCtor} from "../../core";
import {EaseCurve} from "../../animation/easeCurve";
import type {EaseCurveKey} from "../../animation/easeCurve";
import {PointerButton} from "../../input/pointerButton";
import {UiControlSystem} from "../input/uiControlSystem";
import {UiEvents} from "../input/uiEvents";
import type {UiEvent, UiEventOfType} from "../input/uiEvents";
import {acceptsUiInput} from "../input/uiInputTarget";
import {UiInteractable} from "../input/uiInteractable";
import {UiKeyboardSystem} from "../input/uiKeyboardSystem";
import {pointerPlaceIn} from "../input/uiPointerUnits";
import {UiContentBox} from "../node/uiContentBox";
import {measuredContentOf} from "../node/uiEntityContent";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import {curveGraphDistance, curveGraphHitAt, curveTimeAt, curveValueAt, curveValueRange, slopeTowards, tangentHandlePoint} from "./curveGraphGeometry";
import type {CurveGraphGeometry, CurveGraphHit, CurveGraphPoint} from "./curveGraphGeometry";
import {sameCurveKeys, withKeyAdded, withKeyMoved, withTangent} from "./curveKeys";
import type {CurveTangentLink} from "./curveKeys";
import {UiCurveGraph} from "./uiCurveGraph";
import {UiCurveGraphKeys} from "./uiCurveGraphKeys";
import {UiCurveGraphLinesSystem} from "./uiCurveGraphLinesSystem";
import {NO_SELECTED_KEY, UiCurveGraphState} from "./uiCurveGraphState";

const INCLUDE_DISABLED = true;
const TAKES_POINTER = true;
const DRAG_START_COLUMNS = 0.4;
const ADDED_GRAPHS = {includeDisabled: INCLUDE_DISABLED, structuralFilter: "additions" as const};
const NO_KEYS: readonly EaseCurveKey[] = [];

interface EditedGraph {
    readonly entity: Entity;
    readonly graph: UiCurveGraph;
    readonly state: UiCurveGraphState;
    readonly keys: readonly EaseCurveKey[];
}

interface CurveDrag {
    readonly entity: Entity;
    readonly hit: CurveGraphHit;
    readonly geometry: CurveGraphGeometry;
    readonly startKeys: readonly EaseCurveKey[];
    readonly startPlace: CurveGraphPoint;
    readonly tangentLink: CurveTangentLink;
    moved: boolean;
}

function isSamePlace(place: CurveGraphPoint, other: CurveGraphPoint): boolean {
    return curveGraphDistance(place, other) < DRAG_START_COLUMNS;
}

export class UiCurveGraphSystem extends UiControlSystem {
    private readonly _graphs = this.createEntityQuery([UiCurveGraph, UiInteractable]);
    private readonly _newGraphs = {...ADDED_GRAPHS, filterLastUpdated: 0};
    private readonly _content = new UiContentBox();
    private _pressPlace: CurveGraphPoint = {x: 0, y: 0};
    private _drag: CurveDrag | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiKeyboardSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiTextFieldHostSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._graphs);
        this.useKeys(new UiCurveGraphKeys(this.world));
    }

    onUpdate() {
        this._newGraphs.filterLastUpdated = this.lastUpdateStamp;
        this._graphs.stream({write: {interactable: UiInteractable}}, this._newGraphs).consume(({interactable}) => {
            if (interactable.press && interactable.drag) return Unchanged;
            interactable.press = interactable.drag = TAKES_POINTER;
            return undefined;
        });
        const events = this.world.resources.getOrCreate(UiEvents);
        const all = events.events, count = all.length;
        for (let i = 0; i < count; i++) this.follow(events, all[i]);
        if (this._drag !== undefined && this.editedGraph(this._drag.entity) === undefined) this._drag = undefined;
    }

    private follow(events: UiEvents, event: UiEvent): void {
        switch (event.type) {
            case "press":
                if (event.button === PointerButton.Left) this.press(event);
                break;
            case "drag":
                if (event.button === PointerButton.Left) this.dragTo(events, event);
                break;
            case "release":
                if (event.button === PointerButton.Left) this.release(events, event);
                break;
            case "doubleClick":
                if (event.button === PointerButton.Left) this.addKey(events, event);
                break;
        }
    }

    private press(event: UiEventOfType<"press">): void {
        const edited = this.editedGraph(event.target);
        if (edited === undefined) return;
        const {entity, state, keys} = edited;
        const geometry = this.geometryOf(edited), startPlace = this.placeOf(event);
        this._pressPlace = startPlace;
        const hit = curveGraphHitAt(geometry, keys, state.selectedKey, startPlace);
        state.selectedKey = hit?.index ?? NO_SELECTED_KEY;
        if (hit === undefined) return;
        state.draggedRangeOrNone = geometry.valueRange;
        this._drag = {entity, hit, geometry, startKeys: keys, startPlace, tangentLink: event.shift ? "single" : "linked", moved: false};
    }

    private dragTo(events: UiEvents, event: UiEvent): void {
        const drag = this._drag, edited = this.editedGraph(event.target);
        if (drag === undefined || edited === undefined || drag.entity !== event.target) return;
        const place = this.placeOf(event);
        if (!drag.moved && isSamePlace(place, drag.startPlace)) return;
        drag.moved = true;
        const keys = this.draggedKeys(drag, place);
        if (sameCurveKeys(keys, edited.keys)) return;
        edited.graph.curve = new EaseCurve(keys);
        events.emit("change", event.target, event.origin, event.x, event.y);
    }

    private draggedKeys({geometry, hit, startKeys, startPlace, tangentLink}: CurveDrag, place: CurveGraphPoint): readonly EaseCurveKey[] {
        const key = startKeys[hit.index];
        if (hit.kind === "key") {
            const time = key.time + curveTimeAt(geometry, place.x) - curveTimeAt(geometry, startPlace.x);
            const value = key.value + curveValueAt(geometry, place.y) - curveValueAt(geometry, startPlace.y);
            return withKeyMoved(startKeys, hit.index, time, value);
        }
        const handle = tangentHandlePoint(geometry, key, hit.side);
        const target = {x: handle.x + place.x - startPlace.x, y: handle.y + place.y - startPlace.y};
        return withTangent(startKeys, hit.index, hit.side, slopeTowards(geometry, key, hit.side, target), tangentLink);
    }

    private release(events: UiEvents, event: UiEvent): void {
        const drag = this._drag;
        if (drag === undefined || drag.entity !== event.target) return;
        this._drag = undefined;
        const state = this.entityManager.getComponent<UiCurveGraphState>(event.target, UiCurveGraphState);
        if (state !== undefined) state.draggedRangeOrNone = undefined;
        if (drag.moved) events.emit("submit", event.target, event.origin, event.x, event.y);
    }

    private addKey(events: UiEvents, event: UiEvent): void {
        const edited = this.editedGraph(event.target);
        if (edited === undefined || this._drag !== undefined) return;
        const geometry = this.geometryOf(edited), place = this.placeOf(event);
        if (!isSamePlace(place, this._pressPlace) || curveGraphHitAt(geometry, edited.keys, edited.state.selectedKey, place) !== undefined) return;
        const added = withKeyAdded(edited.keys, curveTimeAt(geometry, place.x));
        if (added === undefined) return;
        edited.graph.curve = new EaseCurve(added.keys);
        edited.state.selectedKey = added.index;
        events.emit("change", event.target, event.origin, event.x, event.y);
        events.emit("submit", event.target, event.origin, event.x, event.y);
    }

    private editedGraph(entity: Entity): EditedGraph | undefined {
        if (entity === NULL_ENTITY || !acceptsUiInput(this.entityManager, entity)) return undefined;
        const graph = this.entityManager.getComponent<UiCurveGraph>(entity, UiCurveGraph), state = this.entityManager.getComponent<UiCurveGraphState>(entity, UiCurveGraphState);
        const keys = graph?.curve?.keys ?? NO_KEYS;
        return graph === undefined || state === undefined || keys.length === 0 ? undefined : {entity, graph, state, keys};
    }

    private geometryOf({entity, state, keys}: EditedGraph): CurveGraphGeometry {
        const content = measuredContentOf(this.entityManager, entity, this._content);
        return {widthUnits: content.width, heightUnits: content.height, valueRange: state.draggedRangeOrNone ?? curveValueRange(keys)};
    }

    private placeOf(event: UiEvent): CurveGraphPoint {
        return pointerPlaceIn(this.world, event.target, measuredContentOf(this.entityManager, event.target, this._content), event.x, event.y);
    }
}

export const UI_CURVE_GRAPH_SYSTEMS: readonly SystemCtor<System>[] = [UiCurveGraphSystem, UiCurveGraphLinesSystem];
