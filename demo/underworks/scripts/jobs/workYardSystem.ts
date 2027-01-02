import {commandBufferOf, System} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {JobsConfig} from "../../generated/resources";
import {WorkYard} from "./jobComponents";

const YARD_ROWS = {read: {yard: WorkYard, position: LocalPosition}};
const WITH_ENTITIES = {includeEntity: true} as const;
const YARD_PREFAB_FIELD = "JobsConfig.yardPrefab";
export const JOBS_CONFIG_FILE = "assets/jobs.asset.json";

export class WorkYardSystem extends System {
    private readonly _yards = this.createEntityQuery([WorkYard, LocalPosition]);
    private readonly _built = new Set<Entity>();

    protected override onCreate(): void {
        this.requireResourceForUpdate(JobsConfig);
        this.requireAnyForUpdate(this._yards);
    }

    public onUpdate(): void {
        this._yards.stream(YARD_ROWS, WITH_ENTITIES).consume(({entity, position}) => {
            if (this._built.has(entity)) return;
            this._built.add(entity);
            const prefab = requirePrefab(this.world.resources.get(JobsConfig).yardPrefab, YARD_PREFAB_FIELD, JOBS_CONFIG_FILE);
            const placed = this.world.resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), prefab).rootComponent(LocalPosition);
            placed.x = position.x;
            placed.y = position.y;
        });
    }
}
