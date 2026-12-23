import {bySiblingOrder} from "../../engine/scene/sceneLoadHierarchy";
import {FIRST_SCENE_ENTITY_ID, parseSceneDocument} from "../../engine/scene/sceneDocument";
import {PARENT_COMPONENT_NAME, PARENT_ENTITY_KEY} from "../../engine/scene/sceneDocumentPaths";
import type {SceneDocument} from "../../engine/scene";
import {projectFileVersionOf} from "../project/projectFileVersions";

export type SceneContent = string;

const ID_ABOVE_ROOTS = FIRST_SCENE_ENTITY_ID - 1;

function siblingIdsByParentId(document: SceneDocument): [number, number[]][] {
    const ids = new Set(document.entities.map(record => record.id));
    const siblings = new Map<number, number[]>();
    for (const index of document.entities.map((_, index) => index).sort(bySiblingOrder(document))) {
        const {id, components} = document.entities[index];
        const linked = components[PARENT_COMPONENT_NAME]?.[PARENT_ENTITY_KEY];
        const parentId = typeof linked === "number" && ids.has(linked) ? linked : ID_ABOVE_ROOTS;
        const group = siblings.get(parentId);
        if (group === undefined) siblings.set(parentId, [id]);
        else group.push(id);
    }
    return [...siblings].sort(([a], [b]) => a - b);
}

export async function sceneContentOf(sceneText: string): Promise<SceneContent> {
    const document = parseSceneDocument(sceneText);
    const entities = [...document.entities].sort((a, b) => a.id - b.id).map(({id, name, enabled, components}) => ({id, name, enabled, components}));
    return projectFileVersionOf(JSON.stringify({entities, order: siblingIdsByParentId(document), resources: document.resources}));
}
