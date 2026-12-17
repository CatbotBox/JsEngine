import {BLUEPRINT_PIN_SEPARATOR} from "../../../engine/blueprints/blueprintDocument";
import type {BlueprintLink, BlueprintNodePosition} from "../../../engine/blueprints/blueprintDocument";
import {isSceneJsonObject} from "../../../engine/scene/sceneDocument";
import type {SceneJsonObject, SceneJsonValue} from "../../../engine/scene/sceneDocument";

export type BlueprintState = SceneJsonObject;

export type BlueprintEdit = (state: BlueprintState) => BlueprintState;

export interface BlueprintPinEnd {
    readonly nodeId: string;
    readonly pin: string;
}

const ORIGIN: BlueprintNodePosition = [0, 0];
const NO_VALUES: SceneJsonObject = {};
const NODE_TYPE_SEPARATOR = ".";
const NON_IDENTIFIER_CHARACTERS = /[^A-Za-z0-9_$]+/g;
const FALLBACK_ID_BASE = "node";
const FIRST_ID_NUMBER = 1;

export function pinReference(end: BlueprintPinEnd): string {
    return `${end.nodeId}${BLUEPRINT_PIN_SEPARATOR}${end.pin}`;
}

export function pinEndOf(reference: string): BlueprintPinEnd {
    const at = reference.indexOf(BLUEPRINT_PIN_SEPARATOR);
    return {nodeId: reference.slice(0, at), pin: reference.slice(at + BLUEPRINT_PIN_SEPARATOR.length)};
}

export function sameEnd(a: BlueprintPinEnd, b: BlueprintPinEnd): boolean {
    return a.nodeId === b.nodeId && a.pin === b.pin;
}

function objectsIn(value: SceneJsonValue | undefined): readonly SceneJsonObject[] {
    return Array.isArray(value) ? value.filter(isSceneJsonObject) : [];
}

export function nodesOf(state: BlueprintState): readonly SceneJsonObject[] {
    return objectsIn(state.nodes);
}

export function variablesOf(state: BlueprintState): readonly SceneJsonObject[] {
    return objectsIn(state.variables);
}

export function linksOf(state: BlueprintState): readonly BlueprintLink[] {
    const links = state.links;
    return Array.isArray(links) ? links as unknown as readonly BlueprintLink[] : [];
}

export function withNodes(state: BlueprintState, nodes: readonly SceneJsonObject[]): BlueprintState {
    return {...state, nodes: [...nodes]};
}

export function withLinks(state: BlueprintState, links: readonly BlueprintLink[]): BlueprintState {
    return {...state, links: links.map(([from, to]) => [from, to])};
}

export function withVariables(state: BlueprintState, variables: readonly SceneJsonObject[]): BlueprintState {
    return {...state, variables: [...variables]};
}

export function nodeIdOf(node: SceneJsonObject): string {
    return String(node.id);
}

export function nodeTypeOf(node: SceneJsonObject): string {
    return String(node.type);
}

export function nodePositionOf(node: SceneJsonObject): BlueprintNodePosition {
    const at = node.at;
    return Array.isArray(at) && typeof at[0] === "number" && typeof at[1] === "number" ? [at[0], at[1]] : ORIGIN;
}

export function nodeValuesOf(node: SceneJsonObject): SceneJsonObject {
    return isSceneJsonObject(node.values) ? node.values : NO_VALUES;
}

export function nodeIdsOf(state: BlueprintState): ReadonlySet<string> {
    return new Set(nodesOf(state).map(nodeIdOf));
}

export function roundedPosition(x: number, y: number): BlueprintNodePosition {
    return [Math.round(x), Math.round(y)];
}

export function shortTypeOf(type: string): string {
    const last = type.slice(type.lastIndexOf(NODE_TYPE_SEPARATOR) + NODE_TYPE_SEPARATOR.length).replace(NON_IDENTIFIER_CHARACTERS, "");
    return last.length === 0 ? FALLBACK_ID_BASE : last.charAt(0).toLowerCase() + last.slice(1);
}

export function freshNodeId(type: string, taken: ReadonlySet<string>): string {
    const base = shortTypeOf(type);
    for (let number = FIRST_ID_NUMBER; ; number++) {
        const id = `${base}${number}`;
        if (!taken.has(id)) return id;
    }
}
