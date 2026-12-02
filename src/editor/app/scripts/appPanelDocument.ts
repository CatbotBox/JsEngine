import {parseSceneDocument} from "@jsengine/engine/scene";
import type {SceneDocument} from "@jsengine/engine/scene";
import editorScene from "../scenes/editor.scene.json";

interface SceneEntity {
    readonly id: number;
    readonly name: string;
    readonly components: Readonly<Record<string, unknown>>;
}

const LIST_COMPONENT = "UiList";
const PANEL_ROOT_COMPONENTS = {UiLayout: {direction: "column"}, UiSize: {widthMode: "fill", width: 1, heightMode: "fill", height: 1}};

function parentIdOf(entity: SceneEntity): number | undefined {
    return (entity.components.Parent as {readonly entity?: number} | undefined)?.entity;
}

function withoutRowPrefab(entity: SceneEntity): SceneEntity {
    const list = entity.components[LIST_COMPONENT] as Record<string, unknown> | undefined;
    if (list === undefined) return entity;
    const {rowPrefab: _rowPrefab, ...fields} = list;
    return {...entity, components: {...entity.components, [LIST_COMPONENT]: fields}};
}

export function appPanelDocument(panelName: string): SceneDocument {
    const entities = editorScene.entities as readonly SceneEntity[];
    const panel = entities.find(entity => entity.name === panelName);
    if (panel === undefined) throw new Error(`The editor scene has no panel named ${panelName}`);
    const inPanel = new Set([panel.id]);
    for (let grew = true; grew;) {
        grew = false;
        for (const entity of entities) {
            const parent = parentIdOf(entity);
            if (parent === undefined || !inPanel.has(parent) || inPanel.has(entity.id)) continue;
            inPanel.add(entity.id);
            grew = true;
        }
    }
    const kept = entities.filter(entity => inPanel.has(entity.id)).map(entity => entity.id === panel.id ? {...entity, components: PANEL_ROOT_COMPONENTS} : withoutRowPrefab(entity));
    return parseSceneDocument({...editorScene, entities: kept});
}
