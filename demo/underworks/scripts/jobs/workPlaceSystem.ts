import {commandBufferOf, System} from "@jsengine/engine/core";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {JobsConfig} from "../../generated/resources";
import {LandGround} from "../land/groundComponents";

const JOBS_CONFIG_FILE = "assets/jobs.asset.json";
const PLACE_PREFAB_FIELD = "JobsConfig.places.prefab";

export class WorkPlaceSystem extends System {
    private readonly _grounds = this.createEntityQuery([LandGround]);
    private _isBuilt = false;

    protected override onCreate(): void {
        this.requireResourceForUpdate(JobsConfig);
        this.requireAnyForUpdate(this._grounds);
    }

    public onUpdate(): void {
        if (this._isBuilt) return;
        this._isBuilt = true;
        const {resources} = this.world;
        for (const {prefab, x, y} of resources.get(JobsConfig).places) {
            const position = resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), requirePrefab(prefab, PLACE_PREFAB_FIELD, JOBS_CONFIG_FILE)).rootComponent(LocalPosition);
            position.x = x;
            position.y = y;
        }
    }
}
