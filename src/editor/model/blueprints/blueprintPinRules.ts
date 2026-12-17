import type {BlueprintLink} from "../../../engine/blueprints/blueprintDocument";
import type {BlueprintReportPin} from "../../project/blueprintReportApi";
import {pinEndOf, pinReference} from "./blueprintGraphJson";
import type {BlueprintPinEnd} from "./blueprintGraphJson";
import {linksAfterConnecting} from "./blueprintLinkEdits";
import type {BlueprintConnection} from "./blueprintLinkEdits";

export interface BlueprintPinTarget {
    readonly end: BlueprintPinEnd;
    readonly pin: BlueprintReportPin;
}

export type BlueprintConnectionCheck =
    | {readonly kind: "accepted", readonly connection: BlueprintConnection}
    | {readonly kind: "refused", readonly reason: string};

export const EXEC_PIN_TYPE = "exec";
export const ANY_PIN_TYPE = "any";
export const PENDING_ENTITY_PIN_TYPE = "pendingEntity";

const ENTITY_PIN_TYPE = "entity";
const INTEGER_PIN_TYPE = "integer";
const NUMBER_PIN_TYPE = "number";
const PENDING_ENTITY_GIVEN = "a pending entity, which exists only after the next command buffer playback; only structural nodes take it";

export function linkAccepts(from: string, to: string): boolean {
    if (from === to) return true;
    if (from === EXEC_PIN_TYPE || to === EXEC_PIN_TYPE || from === PENDING_ENTITY_PIN_TYPE) return false;
    if (to === PENDING_ENTITY_PIN_TYPE) return from === ENTITY_PIN_TYPE;
    return to === ANY_PIN_TYPE || (from === INTEGER_PIN_TYPE && to === NUMBER_PIN_TYPE);
}

export function describePinType(type: string): string {
    if (type === PENDING_ENTITY_PIN_TYPE) return "pending entity";
    return type === EXEC_PIN_TYPE ? "execution" : type;
}

function reaches(links: readonly BlueprintLink[], start: string, goal: string): boolean {
    const seen = new Set<string>([start]);
    const queue = [start];
    for (let at = 0; at < queue.length; at++) {
        if (queue[at] === goal) return true;
        for (const [from, to] of links) {
            const next = pinEndOf(to).nodeId;
            if (pinEndOf(from).nodeId !== queue[at] || seen.has(next)) continue;
            seen.add(next);
            queue.push(next);
        }
    }
    return false;
}

export function checkConnection(a: BlueprintPinTarget, b: BlueprintPinTarget, links: readonly BlueprintLink[]): BlueprintConnectionCheck {
    if (a.end.nodeId === b.end.nodeId) return {kind: "refused", reason: `${a.end.nodeId} cannot link to itself`};
    if (a.pin.direction === b.pin.direction) {
        const role = a.pin.direction === "in" ? "inputs" : "outputs";
        return {kind: "refused", reason: `${pinReference(a.end)} and ${pinReference(b.end)} are both ${role}; a link goes from an output to an input`};
    }
    const output = a.pin.direction === "out" ? a : b, input = output === a ? b : a;
    if (!linkAccepts(output.pin.type, input.pin.type)) {
        const given = output.pin.type === PENDING_ENTITY_PIN_TYPE ? PENDING_ENTITY_GIVEN : describePinType(output.pin.type);
        return {kind: "refused", reason: `${pinReference(input.end)} takes ${describePinType(input.pin.type)}, and ${pinReference(output.end)} gives ${given}`};
    }
    const connection: BlueprintConnection = {from: output.end, to: input.end, kind: output.pin.type === EXEC_PIN_TYPE ? "exec" : "data"};
    if (reaches(linksAfterConnecting(links, connection), input.end.nodeId, output.end.nodeId)) {
        return {kind: "refused", reason: `${output.end.nodeId} already follows ${input.end.nodeId}, so this link would make a cycle`};
    }
    return {kind: "accepted", connection};
}
