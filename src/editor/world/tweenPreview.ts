import {LoopMode, TweenComponent, TweenEnd} from "../../engine/animation";
import type {Entity, World} from "../../engine/core";
import type {ComponentCtor} from "../../engine/core/componentType";
import {untrackedComponentOf} from "../../engine/scene";
import type {ComponentSchemaRegistry} from "../../engine/scene";
import type {AnyCT} from "../../engine/util/tokenUtils";
import {isSceneEntityHandle, requireSceneEntity} from "./entityInspection";
import {subtreeOf} from "./hierarchyEditing";
import {editorWorldSnapshot} from "./editorSnapshots";
import type {EditorWorldSnapshot} from "./editorSnapshots";
import type {SceneRecordIds} from "./sceneRecordIds";

export const NOTHING_TO_PREVIEW_TEXT = "The selected entities and their descendants have no tween to preview";

interface TweenRow {
    readonly entity: Entity;
    readonly type: AnyCT;
    readonly tween: TweenComponent;
}

interface PlayedTween {
    readonly entity: Entity;
    readonly type: AnyCT;
}

function isTweenType(type: AnyCT): boolean {
    return type.ctor.prototype instanceof TweenComponent;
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
                if (isSceneEntityHandle(world, entity)) rows.push({entity, type, tween: column.get(row) as TweenComponent});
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
        public readonly snapshot: EditorWorldSnapshot,
        private readonly played: readonly PlayedTween[],
        private readonly endsByItself: boolean,
    ) {
    }

    public static start(world: World, registry: ComponentSchemaRegistry, roots: readonly Entity[], recordIds: SceneRecordIds): TweenPreview {
        const previewed = previewedEntities(world, roots);
        const rows = restorableTweenRows(world, registry);
        const played = rows.filter(row => previewed.has(row.entity));
        if (played.length === 0) throw new Error(NOTHING_TO_PREVIEW_TEXT);
        const snapshot = editorWorldSnapshot(world, registry, recordIds);
        const endsByItself = played.every(row => row.tween.loop === LoopMode.Once);
        for (const row of rows) {
            if (previewed.has(row.entity)) row.tween.onComplete = TweenEnd.Keep;
            else row.tween.finished = true;
        }
        return new TweenPreview(snapshot, played.map(({entity, type}) => ({entity, type})), endsByItself);
    }

    public get tweenTypes(): ComponentCtor<TweenComponent>[] {
        return [...new Set(this.played.map(played => played.type.ctor as ComponentCtor<TweenComponent>))];
    }

    public hasFinished(world: World): boolean {
        return this.endsByItself && this.played.every(({entity, type}) => untrackedComponentOf<TweenComponent>(world, entity, type)?.finished ?? true);
    }
}
