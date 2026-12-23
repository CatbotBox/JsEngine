import {EntityQuery} from "../../src/engine/core";
import type {Entity, World} from "../../src/engine/core";
import {SettingRow, SETTINGS_DOCUMENT, SettingValue} from "../../src/engine/gameSettings";
import type {MemorySaveDataStore} from "../../src/engine/saveData";
import {Parent} from "../../src/engine/translation";
import {UiFocus} from "../../src/engine/ui";

export function settingFieldAround(world: World, entity: Entity): string | undefined {
    const entityManager = world.entityManager;
    for (let node: Entity | undefined = entity; node !== undefined && entityManager.exists(node); node = entityManager.getComponent<Parent>(node, Parent)?.entity) {
        const row = entityManager.getComponent<SettingRow>(node, SettingRow);
        if (row !== undefined) return row.field;
    }
    return undefined;
}

export function focusedSettingField(world: World): string | undefined {
    return settingFieldAround(world, world.resources.getOrCreate(UiFocus).focused);
}

export function settingValueShowing(world: World, field: string): Entity {
    const values: Entity[] = [], query = new EntityQuery(world, [SettingValue]);
    query.stream({read: {value: SettingValue}}, {includeEntity: true}).forEach(({entity}) => {
        if (settingFieldAround(world, entity) === field) values.push(entity);
    });
    query.dispose();
    if (values.length !== 1) throw new Error(`expected one widget for the setting "${field}", found ${values.length}`);
    return values[0];
}

export function savedSettingsIn(store: MemorySaveDataStore): Record<string, unknown> {
    const text = store.texts.get(SETTINGS_DOCUMENT.key);
    return text === undefined ? {} : (JSON.parse(text) as {readonly data: Record<string, unknown>}).data;
}
