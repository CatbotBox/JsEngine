import {BLUEPRINT_PIN_SEPARATOR} from "../../../engine/blueprints/blueprintDocument";
import type {BlueprintLink} from "../../../engine/blueprints/blueprintDocument";
import {isSceneJsonObject} from "../../../engine/scene/sceneDocument";
import type {SceneJsonObject} from "../../../engine/scene/sceneDocument";
import type {BlueprintPoint} from "./blueprintGeometry";
import {freshNodeId, linksOf, nodeIdOf, nodePositionOf, nodesOf, nodeTypeOf, pinEndOf, pinReference, roundedPosition, withLinks, withNodes} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {takenNodeIdsOf} from "./blueprintNodeEdits";
import type {AddedBlueprintNodes} from "./blueprintNodeEdits";

export interface BlueprintClipboard {
    readonly nodes: readonly SceneJsonObject[];
    readonly links: readonly BlueprintLink[];
}

export const BLUEPRINT_CLIPBOARD_FORMAT = "jsengine-blueprint-nodes";
export const DUPLICATE_OFFSET: BlueprintPoint = {x: 40, y: 40};

const LINK_ENDS = 2;
const PIN_REFERENCE_PARTS = 2;

function isCopiedNode(value: unknown): value is SceneJsonObject {
    return isSceneJsonObject(value) && typeof value.id === "string" && value.id.length > 0 && !value.id.includes(BLUEPRINT_PIN_SEPARATOR) && typeof value.type === "string" && value.type.length > 0;
}

function isPinReferenceAmong(end: unknown, ids: ReadonlySet<string>): boolean {
    if (typeof end !== "string") return false;
    const parts = end.split(BLUEPRINT_PIN_SEPARATOR);
    return parts.length === PIN_REFERENCE_PARTS && parts.every(part => part.length > 0) && ids.has(parts[0]);
}

function isLinkAmong(value: unknown, ids: ReadonlySet<string>): value is BlueprintLink {
    return Array.isArray(value) && value.length === LINK_ENDS && value.every(end => isPinReferenceAmong(end, ids));
}

export function clipboardTextOf(state: BlueprintState, ids: ReadonlySet<string>): string | undefined {
    const nodes = nodesOf(state).filter(node => ids.has(nodeIdOf(node)));
    if (nodes.length === 0) return undefined;
    const links = linksOf(state).filter(([from, to]) => ids.has(pinEndOf(from).nodeId) && ids.has(pinEndOf(to).nodeId));
    return JSON.stringify({format: BLUEPRINT_CLIPBOARD_FORMAT, nodes, links});
}

export function parseBlueprintClipboard(text: string): BlueprintClipboard | undefined {
    let value: unknown;
    try {
        value = JSON.parse(text) as unknown;
    } catch {
        return undefined;
    }
    if (!isSceneJsonObject(value) || value.format !== BLUEPRINT_CLIPBOARD_FORMAT || !Array.isArray(value.nodes) || !Array.isArray(value.links)) return undefined;
    const nodes = value.nodes;
    if (nodes.length === 0 || !nodes.every(isCopiedNode)) return undefined;
    const ids = new Set(nodes.map(nodeIdOf));
    if (ids.size !== nodes.length) return undefined;
    const links = value.links;
    return links.every(link => isLinkAmong(link, ids)) ? {nodes, links: links as unknown as BlueprintLink[]} : undefined;
}

export function clipboardCorner(clipboard: BlueprintClipboard): BlueprintPoint {
    const positions = clipboard.nodes.map(nodePositionOf);
    return {x: Math.min(...positions.map(([x]) => x)), y: Math.min(...positions.map(([, y]) => y))};
}

export function withPastedNodes(state: BlueprintState, clipboard: BlueprintClipboard, corner: BlueprintPoint): AddedBlueprintNodes {
    const taken = takenNodeIdsOf(state);
    const renamed = new Map<string, string>();
    const from = clipboardCorner(clipboard);
    const pasted = clipboard.nodes.map((node): SceneJsonObject => {
        const id = freshNodeId(nodeTypeOf(node), taken);
        taken.add(id);
        renamed.set(nodeIdOf(node), id);
        const [x, y] = nodePositionOf(node);
        return {...node, id, at: [...roundedPosition(corner.x + x - from.x, corner.y + y - from.y)]};
    });
    const remapped = (reference: string): string => {
        const end = pinEndOf(reference);
        return pinReference({nodeId: renamed.get(end.nodeId) ?? end.nodeId, pin: end.pin});
    };
    const links = clipboard.links.map(([source, target]): BlueprintLink => [remapped(source), remapped(target)]);
    return {state: withLinks(withNodes(state, [...nodesOf(state), ...pasted]), [...linksOf(state), ...links]), ids: pasted.map(nodeIdOf)};
}
