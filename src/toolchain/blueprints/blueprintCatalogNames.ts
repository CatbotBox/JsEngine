import {compareText} from "../generate/projectSources";
import type {BlueprintCatalog} from "./blueprintCatalog";
import {BEFORE_TRANSLATION_GROUP} from "./blueprintEngineNames";

export function requirableComponentsOf(catalog: BlueprintCatalog, path: string): readonly string[] {
    return [...catalog.types.values()].filter(type => type.role === "component" && type.blueprintPath !== path).map(type => type.name).sort(compareText);
}

export function orderableSystemsOf(catalog: BlueprintCatalog, path: string): readonly string[] {
    return [...catalog.systems.entries()]
        .filter(([, system]) => system.blueprintPath !== path && (system.groupOrUnknown === undefined || system.groupOrUnknown === BEFORE_TRANSLATION_GROUP.name))
        .map(([name]) => name)
        .sort(compareText);
}
