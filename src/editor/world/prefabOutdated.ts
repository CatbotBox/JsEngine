import type {ComponentSchemaRegistry, SceneDocument} from "../../engine/scene";
import {matchPrefabEntities, overridesRecordedIn} from "./prefabMatching";
import type {PrefabMatch} from "./prefabMatching";
import {diffPrefabOverrides} from "./prefabOverrides";

function ordersChildrenDifferently({prefabTree, instanceTree, instanceIndexOf, prefabIndexOf}: PrefabMatch): boolean {
    for (const [prefabIndex, instanceIndex] of instanceIndexOf) {
        const wanted = prefabTree.childrenOf(prefabIndex).filter(child => instanceIndexOf.has(child));
        const present = instanceTree.childrenOf(instanceIndex).map(child => prefabIndexOf.get(child)).filter(child => child !== undefined && wanted.includes(child));
        const shared = wanted.filter(child => present.includes(child));
        if (shared.some((child, position) => child !== present[position])) return true;
    }
    return false;
}

export function isOutdated(prefab: SceneDocument, instance: SceneDocument, registry: ComponentSchemaRegistry): boolean {
    const match = matchPrefabEntities(prefab, instance);
    if (match.leftoverPrefabIdOf.size > 0) return true;
    if (prefab.entities.some((record, index) => !match.listedPrefabIds.has(record.id) && !match.instanceIndexOf.has(index))) return true;
    const recorded = new Set(overridesRecordedIn(instance.entities[match.instanceTree.roots[0]]));
    return diffPrefabOverrides(prefab, instance, registry).some(path => !recorded.has(path)) || ordersChildrenDifferently(match);
}
