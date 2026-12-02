import {LoopMode, Tween, TweenEnd} from "../../engine/animation";
import type {Entity, World} from "../../engine/core";
import type {ComponentCtor} from "../../engine/core/componentType";
import {serializeWorld, untrackedComponentOf} from "../../engine/scene";
import type {ComponentSchemaRegistry, SceneSnapshot} from "../../engine/scene";
import type {AnyCT} from "../../engine/util/tokenUtils";
import type {EditorOp} from "../editorProtocol";
import {isSceneEntityHandle, requireSceneEntity} from "./entityInspection";
import {subtreeOf} from "./hierarchyEditing";

export type TweenPreviewEffect = "keeps" | "ends" | "rejects";

export const EDIT_DURING_TWEEN_PREVIEW_TEXT = "Cannot edit the scene while tweens preview; stop the preview first, which restores the scene";
export const NOTHING_TO_PREVIEW_TEXT = "The selected entities and their descendants have no tween to preview";

export const TWEEN_PREVIEW_EFFECTS: Readonly<Record<EditorOp, TweenPreviewEffect>> = {
    describeSchemas: "keeps",
    listEntities: "keeps",
    getEntity: "keeps",
    getField: "keeps",
    setField: "rejects",
    setFields: "rejects",
    addComponent: "rejects",
    removeComponent: "rejects",
    createEntity: "rejects",
    destroyEntity: "rejects",
    setEnabled: "rejects",
    renameEntity: "rejects",
    setParent: "rejects",
    duplicateEntities: "rejects",
    serializeEntities: "ends",
    instantiateEntities: "rejects",
    getPrefabOverrides: "keeps",
    getEntitySystems: "keeps",
    listSystems: "keeps",
    getSystem: "keeps",
    revertPrefabInstance: "rejects",
    applyPrefabInstance: "rejects",
    updatePrefabInstances: "ends",
    pickEntities: "keeps",
    setEditorCamera: "keeps",
    getViewInfo: "keeps",
    setSelection: "keeps",
    saveScene: "ends",
    loadScene: "ends",
    unloadScene: "ends",
    setActiveScene: "ends",
    exportSnapshot: "ends",
    importSnapshot: "ends",
    setMode: "ends",
    step: "ends",
    describeAssetTypes: "keeps",
    getTickStats: "keeps",
    getResource: "keeps",
    setResourceField: "rejects",
    addResource: "rejects",
    removeResource: "rejects",
    listSettings: "keeps",
    reloadDataAsset: "ends",
    reloadPrefab: "ends",
    defaultResourceFields: "keeps",
    startTweenPreview: "ends",
    stopTweenPreview: "ends",
    startNetworkServer: "ends",
    getNetworkStats: "keeps",
};

interface TweenRow {
    readonly entity: Entity;
    readonly type: AnyCT;
    readonly tween: Tween;
}

interface PlayedTween {
    readonly entity: Entity;
    readonly type: AnyCT;
}

function isTweenType(type: AnyCT): boolean {
    return type.ctor.prototype instanceof Tween;
}

function restorableTweenRows(world: World, registry: ComponentSchemaRegistry): TweenRow[] {
    const rows: TweenRow[] = [];
    for (const archetype of world.archetypes.values()) {
        const types = archetype.componentTypes.filter(type => isTweenType(type) && registry.byType(type) !== undefined);
        if (types.length === 0) continue;
        const count = archetype.entityCountIncludingDisabled;
        for (const type of types) {
            const column = archetype.getColumn(type)!;
            for (let row = 0; row < count; row++) {
                const entity = archetype.getEntityAtIndex(row);
                if (isSceneEntityHandle(world, entity)) rows.push({entity, type, tween: column.get(row) as Tween});
            }
        }
    }
    return rows;
}

function previewedEntities(world: World, roots: readonly Entity[]): Set<Entity> {
    const previewed = new Set<Entity>();
    for (const root of roots) for (const entity of subtreeOf(world, requireSceneEntity(world, root))) previewed.add(entity);
    return previewed;
}

export class TweenPreview {
    private constructor(
        public readonly snapshot: SceneSnapshot,
        private readonly played: readonly PlayedTween[],
        private readonly endsByItself: boolean,
    ) {
    }

    public static start(world: World, registry: ComponentSchemaRegistry, roots: readonly Entity[]): TweenPreview {
        const previewed = previewedEntities(world, roots);
        const rows = restorableTweenRows(world, registry);
        const played = rows.filter(row => previewed.has(row.entity));
        if (played.length === 0) throw new Error(NOTHING_TO_PREVIEW_TEXT);
        const snapshot = serializeWorld(world, registry);
        const endsByItself = played.every(row => row.tween.loop === LoopMode.Once);
        for (const row of rows) {
            if (previewed.has(row.entity)) row.tween.onComplete = TweenEnd.Keep;
            else row.tween.finished = true;
        }
        return new TweenPreview(snapshot, played.map(({entity, type}) => ({entity, type})), endsByItself);
    }

    public get tweenTypes(): ComponentCtor<Tween>[] {
        return [...new Set(this.played.map(played => played.type.ctor as ComponentCtor<Tween>))];
    }

    public hasFinished(world: World): boolean {
        return this.endsByItself && this.played.every(({entity, type}) => untrackedComponentOf<Tween>(world, entity, type)?.finished ?? true);
    }
}
