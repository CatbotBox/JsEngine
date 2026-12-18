import {compareText} from "../generate/projectSources";
import {identifierFrom, lowerFirst} from "./blueprintNames";
import type {BlueprintFieldOwner, EntityFilter} from "./blueprintNodeDefinition";

export type ComponentClassOf = (owner: BlueprintFieldOwner) => string;

const LIST_SEPARATOR = ", ";
const NO_EXCLUDED = 0;

function byName(owners: readonly BlueprintFieldOwner[]): BlueprintFieldOwner[] {
    return [...owners].sort((a, b) => compareText(a.name, b.name));
}

function classListText(owners: readonly BlueprintFieldOwner[], classOf: ComponentClassOf): string {
    return `[${byName(owners).map(classOf).join(LIST_SEPARATOR)}]`;
}

export function queryArgumentsText(filter: EntityFilter, classOf: ComponentClassOf): string {
    const included = classListText(filter.withComponents, classOf);
    if (filter.withoutComponents.length === NO_EXCLUDED) return included;
    return `${included}${LIST_SEPARATOR}${classListText(filter.withoutComponents, classOf)}`;
}

export function queryNameHint(filter: EntityFilter, suffix: string): string {
    const [first] = byName(filter.withComponents);
    return `${identifierFrom(lowerFirst(first.name))}${suffix}`;
}
