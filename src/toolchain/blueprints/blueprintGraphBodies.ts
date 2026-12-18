import type {BlueprintDocument, BlueprintFunction, BlueprintLink, BlueprintNode} from "../../engine/blueprints/blueprintDocument";
import {STARTED_TAG_SUFFIX, SYSTEM_SUFFIX} from "./blueprintModule";

export interface EventGraphBody {
    readonly kind: "events";
    readonly nodes: readonly BlueprintNode[];
    readonly links: readonly BlueprintLink[];
}

export interface FunctionBody {
    readonly kind: "function";
    readonly nodes: readonly BlueprintNode[];
    readonly links: readonly BlueprintLink[];
    readonly graphFunction: BlueprintFunction;
    readonly index: number;
}

export type BlueprintBody = EventGraphBody | FunctionBody;

export function graphModuleNames(document: BlueprintDocument): ReadonlySet<string> {
    const name = document.component.name;
    return new Set([name, `${name}${STARTED_TAG_SUFFIX}`, `${name}${SYSTEM_SUFFIX}`, ...document.functions.map(each => each.name)]);
}

export function functionBodiesOf(document: BlueprintDocument): FunctionBody[] {
    return document.functions.map((graphFunction, index) => ({kind: "function", nodes: graphFunction.nodes, links: graphFunction.links, graphFunction, index}));
}
