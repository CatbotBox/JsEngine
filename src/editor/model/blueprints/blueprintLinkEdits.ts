import type {BlueprintLink} from "../../../engine/blueprints/blueprintDocument";
import {linksOf, pinEndOf, pinReference, sameEnd, withLinks} from "./blueprintGraphJson";
import type {BlueprintPinEnd, BlueprintState} from "./blueprintGraphJson";

export type BlueprintLinkKind = "exec" | "data";

export interface BlueprintConnection {
    readonly from: BlueprintPinEnd;
    readonly to: BlueprintPinEnd;
    readonly kind: BlueprintLinkKind;
}

export function sameLink(a: BlueprintLink, b: BlueprintLink): boolean {
    return a[0] === b[0] && a[1] === b[1];
}

export function linksAfterConnecting(links: readonly BlueprintLink[], connection: BlueprintConnection): readonly BlueprintLink[] {
    const link: BlueprintLink = [pinReference(connection.from), pinReference(connection.to)];
    if (links.some(existing => sameLink(existing, link))) return links;
    const replaced = ([from, to]: BlueprintLink): boolean => connection.kind === "exec" ? from === link[0] : to === link[1];
    return [...links.filter(existing => !replaced(existing)), link];
}

export function withConnection(state: BlueprintState, connection: BlueprintConnection): BlueprintState {
    const links = linksOf(state);
    const connected = linksAfterConnecting(links, connection);
    return connected === links ? state : withLinks(state, connected);
}

export function withoutLink(state: BlueprintState, link: BlueprintLink): BlueprintState {
    return withLinks(state, linksOf(state).filter(existing => !sameLink(existing, link)));
}

export function linksInto(state: BlueprintState, end: BlueprintPinEnd): readonly BlueprintLink[] {
    return linksOf(state).filter(([, to]) => sameEnd(pinEndOf(to), end));
}
