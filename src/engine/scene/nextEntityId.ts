import {FIRST_SCENE_ENTITY_ID} from "./sceneDocument";
import type {SceneDocument} from "./sceneDocument";

const ID_STEP = 1;

export function nextIdAfter(ids: Iterable<number>, lowest: number = FIRST_SCENE_ENTITY_ID): number {
    let next = lowest;
    for (const id of ids) next = Math.max(next, id + ID_STEP);
    return next;
}

export function nextEntityIdOf(document: SceneDocument): number {
    return nextIdAfter(document.entities.map(record => record.id), document.nextEntityId);
}

export function withNextEntityId(document: SceneDocument, nextEntityId: number): SceneDocument {
    const {format, version, nextEntityId: _, ...content} = document;
    const unlisted: SceneDocument = {format, version, ...content};
    return nextEntityId > nextEntityIdOf(unlisted) ? {format, version, nextEntityId, ...content} : unlisted;
}
