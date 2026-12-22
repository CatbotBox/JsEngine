import type {Entity, EntityManager, EntityQuery} from "@jsengine/engine/core";
import {ShownWhenComplete} from "./menuComponents";

const PART_ROWS = {read: {part: ShownWhenComplete}};
const WITH_DISABLED_ENTITIES = {includeDisabled: true, includeEntity: true} as const;

export class CompleteParts {
    private readonly _toToggle: Entity[] = [];
    private _entityManager!: EntityManager;
    private _shown = false;

    public constructor(private readonly parts: EntityQuery<[typeof ShownWhenComplete]>) {
    }

    public show(entityManager: EntityManager, shown: boolean): void {
        this._entityManager = entityManager;
        this._shown = shown;
        this._toToggle.length = 0;
        this.parts.stream(PART_ROWS, WITH_DISABLED_ENTITIES).consume(this.collect);
        for (const entity of this._toToggle) entityManager.setEnabledState(entity, shown);
    }

    private readonly collect = ({entity}: {entity: Entity}): void => {
        if (this._entityManager.isEnabled(entity) !== this._shown) this._toToggle.push(entity);
    };
}
