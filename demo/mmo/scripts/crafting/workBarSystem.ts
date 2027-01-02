import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, PredictedSimulationGroup} from "@jsengine/engine/network";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {requirePrefab, SpawnedPiece} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {CraftingConfig} from "../../generated/resources";
import {Worker} from "../jobs/jobComponents";
import {ownWorkerIn} from "../jobs/look/ownWorker";
import {craftWordsOf} from "./craftWords";
import {WorkBarPart} from "./gearLookComponents";

const CRAFTING_CONFIG_FILE = "assets/crafting.asset.json";
const BAR_PREFAB_FIELD = "CraftingConfig.barPrefab";
const BAR_PIECE = "mmo.workBar";
const PART_ROWS = {read: {part: WorkBarPart}, write: {sprite: Sprite}};
const NOTHING_DONE = 0;
const HIDDEN = 0;
const SHOWN = 1;

export class WorkBarSystem extends System {
    private readonly _workers = this.createEntityQuery([Worker, GhostOwner]);
    private readonly _parts = this.createEntityQuery([WorkBarPart, Sprite]);
    private readonly _bar = new SpawnedPiece(this, BAR_PIECE);

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(CraftingConfig);
        this.requireAnyForUpdate(this._workers);
    }

    public onUpdate(): void {
        const {barPrefab, barBelowUnits} = this.world.resources.get(CraftingConfig), own = ownWorkerIn(this.world, this._workers), donePercent = craftWordsOf(this.world, own)?.donePercent ?? NOTHING_DONE;
        if (!this._bar.exists) this._bar.spawn(requirePrefab(barPrefab, BAR_PREFAB_FIELD, CRAFTING_CONFIG_FILE));
        const at = this.entityManager.getComponent<LocalPosition>(own, LocalPosition), bar = this.entityManager.getComponent<LocalPosition>(this._bar.entity, LocalPosition);
        if (at === undefined || bar === undefined) return;
        bar.x = at.x;
        bar.y = at.y + barBelowUnits;
        this._parts.stream(PART_ROWS).consume(({part: {fromPercent}, sprite}) => {
            const opacity = donePercent > fromPercent ? SHOWN : HIDDEN;
            if (sprite.opacity === opacity) return Unchanged;
            sprite.opacity = opacity;
            return undefined;
        });
    }
}
