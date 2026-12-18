import {blueprintValueExpectation, defaultBlueprintValue, isBlueprintValue, isBlueprintValueType} from "../../../engine/blueprints/blueprintValues";
import type {BlueprintValue} from "../../../engine/blueprints/blueprintValues";
import type {SceneJsonValue} from "../../../engine/scene/sceneDocument";
import type {BlueprintReportPin} from "../../project/blueprintReportApi";
import {setLiteral} from "./blueprintGraphActions";
import type {BlueprintGraphEditing} from "./blueprintGraphEditing";
import {pinReference} from "./blueprintGraphJson";
import {pinLayoutOf} from "./blueprintLayout";

export interface BlueprintLiteralTarget {
    readonly nodeId: string;
    readonly pin: string;
}

export type BlueprintLiteralControl = "text" | "toggle";

export type BlueprintLiteralValue = SceneJsonValue | BlueprintValue;

export interface BlueprintEditableLiteral {
    readonly target: BlueprintLiteralTarget;
    readonly pin: BlueprintReportPin;
    readonly control: BlueprintLiteralControl;
    readonly value: BlueprintLiteralValue;
}

export type BlueprintLiteralCommit =
    | {readonly kind: "set"}
    | {readonly kind: "unchanged"}
    | {readonly kind: "refused", readonly reason: string}
    | {readonly kind: "gone"};

const TEXT_TYPES: ReadonlySet<string> = new Set(["number", "integer", "string", "vec2", "vec3"]);
const TOGGLE_TYPE = "boolean";
const VECTOR_TYPES: ReadonlySet<string> = new Set(["vec2", "vec3"]);
const VECTOR_SEPARATOR = ", ";
const VECTOR_PARTS = /[\s,]+/;
const VECTOR_BRACKETS = /^[\s([]+|[\s)\]]+$/g;
const NO_TEXT = "";
const SET: BlueprintLiteralCommit = {kind: "set"};
const UNCHANGED: BlueprintLiteralCommit = {kind: "unchanged"};
const GONE: BlueprintLiteralCommit = {kind: "gone"};

export function literalControlOf(type: string): BlueprintLiteralControl | undefined {
    if (type === TOGGLE_TYPE) return "toggle";
    return TEXT_TYPES.has(type) ? "text" : undefined;
}

export function shownLiteralValue(type: string, valueOrNone: SceneJsonValue | undefined, fallbackOrNone: BlueprintValue | undefined): BlueprintLiteralValue | undefined {
    if (valueOrNone !== undefined) return valueOrNone;
    if (fallbackOrNone !== undefined) return fallbackOrNone;
    return literalControlOf(type) !== undefined && isBlueprintValueType(type) ? defaultBlueprintValue(type) : undefined;
}

export function literalEditText(value: BlueprintLiteralValue): string {
    if (Array.isArray(value)) return value.join(VECTOR_SEPARATOR);
    if (typeof value === "string") return value;
    return value === null || typeof value === "object" ? NO_TEXT : String(value);
}

function numbersIn(text: string): number[] {
    const inner = text.replace(VECTOR_BRACKETS, NO_TEXT);
    return inner.length === 0 ? [] : inner.split(VECTOR_PARTS).map(part => part.trim() === NO_TEXT ? Number.NaN : Number(part));
}

export function parsedLiteralText(type: string, text: string): SceneJsonValue | undefined {
    if (!isBlueprintValueType(type) || literalControlOf(type) !== "text") return undefined;
    let value: SceneJsonValue;
    if (type === "string") value = text;
    else if (VECTOR_TYPES.has(type)) value = numbersIn(text);
    else value = text.trim() === NO_TEXT ? Number.NaN : Number(text);
    return isBlueprintValue(type, value) ? value : undefined;
}

export function editableLiteralOf(editor: BlueprintGraphEditing, target: BlueprintLiteralTarget): BlueprintEditableLiteral | undefined {
    const placed = pinLayoutOf(editor.layout?.byId.get(target.nodeId), target.pin, "in"), document = editor.document;
    const control = placed === undefined ? undefined : literalControlOf(placed.pin.type);
    if (placed === undefined || control === undefined || document === undefined) return undefined;
    const reference = pinReference(placed.end);
    if (document.links.some(link => link[1] === reference)) return undefined;
    const stored = document.nodes.find(node => node.id === target.nodeId)?.values[target.pin];
    const value = shownLiteralValue(placed.pin.type, stored, placed.pin.fallback);
    return value === undefined ? undefined : {target, pin: placed.pin, control, value};
}

function sameValue(left: BlueprintLiteralValue, right: BlueprintLiteralValue): boolean {
    return JSON.stringify(left) === JSON.stringify(right);
}

export function commitLiteralText(editor: BlueprintGraphEditing, target: BlueprintLiteralTarget, text: string): BlueprintLiteralCommit {
    const editable = editableLiteralOf(editor, target);
    if (editable === undefined || editable.control !== "text") return GONE;
    const type = editable.pin.type, value = parsedLiteralText(type, text);
    if (value === undefined) return {kind: "refused", reason: `${target.pin} takes ${isBlueprintValueType(type) ? blueprintValueExpectation(type) : type}`};
    if (sameValue(value, editable.value)) return UNCHANGED;
    return setLiteral(editor, target.nodeId, target.pin, value) ? SET : UNCHANGED;
}

export function toggleLiteral(editor: BlueprintGraphEditing, target: BlueprintLiteralTarget): boolean {
    const editable = editableLiteralOf(editor, target);
    if (editable === undefined || editable.control !== "toggle") return false;
    return setLiteral(editor, target.nodeId, target.pin, editable.value !== true);
}

export function sameLiteralTarget(left: BlueprintLiteralTarget | undefined, right: BlueprintLiteralTarget | undefined): boolean {
    return left?.nodeId === right?.nodeId && left?.pin === right?.pin;
}
