import type {Entity, EntityManager} from "@jsengine/engine/core";
import {Parent} from "@jsengine/engine/translation";
import {SwarmSetting} from "./settingsComponents";

export function settingOf(entityManager: EntityManager, entity: Entity): SwarmSetting | undefined {
    for (let node: Entity | undefined = entity; node !== undefined; node = entityManager.getComponent<Parent>(node, Parent)?.entity) {
        const setting = entityManager.getComponent<SwarmSetting>(node, SwarmSetting);
        if (setting !== undefined) return setting;
    }
    return undefined;
}

export function requireSettingOf(entityManager: EntityManager, entity: Entity): SwarmSetting {
    const setting = settingOf(entityManager, entity);
    if (setting !== undefined) return setting;
    throw new Error(`"${entityManager.nameOf(entity) ?? entity}" in the settings menu sits in no SwarmSetting row`);
}
