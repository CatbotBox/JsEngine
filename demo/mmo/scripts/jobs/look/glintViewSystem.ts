import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {GhostOwner, PredictedSimulationGroup, PredictionTick} from "@jsengine/engine/network";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {requirePrefab, SpawnedPiece} from "@jsengine/engine/scene";
import {LocalPosition, LocalScale} from "@jsengine/engine/translation";
import {JobLook, JobsConfig} from "../../../generated/resources";
import type {GlintLook} from "../../../generated/resources";
import {gatherTicksOf, glintFromHeap} from "../glintChase";
import type {GatherTicks} from "../glintChase";
import {WorkSpots} from "../workSpots";
import type {PlacedSpot} from "../workSpots";
import {Station} from "../../crafting/craftComponents";
import {GlintChase, NO_HEAP, Worker} from "../jobComponents";
import {GlintRing, GlintStar} from "./lookComponents";
import {ownWorkerIn} from "./ownWorker";

const JOB_LOOK_FILE = "assets/jobLook.asset.json";
const GLINT_PREFAB_FIELD = "JobLook.glintPrefab";
const LOOSE_PIPE_PREFAB_FIELD = "JobLook.loosePipePrefab";
const GLINT_PIECE = "mmo.glint";
const LOOSE_PIPE_PIECE = "mmo.loosePipe";
const PICTURE_ROWS = {write: {sprite: Sprite, scale: LocalScale}};
const HIDDEN = 0;
const SHOWN = 1;
const FULL_SIZE = 1;
const HALF_TURN_RAD = Math.PI;

function scaleTo(scale: LocalScale, size: number): void {
    scale.x = size;
    scale.y = size;
}

export class GlintViewSystem extends System {
    private readonly _workers = this.createEntityQuery([Worker, GhostOwner]);
    private readonly _stars = this.createEntityQuery([GlintStar, Sprite, LocalScale]);
    private readonly _rings = this.createEntityQuery([GlintRing, Sprite, LocalScale]);
    private readonly _glint = new SpawnedPiece(this, GLINT_PIECE);
    private readonly _pipe = new SpawnedPiece(this, LOOSE_PIPE_PIECE);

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
        this.requireResourceForUpdate(JobsConfig);
        this.requireResourceForUpdate(JobLook);
        this.requireAnyForUpdate(this._workers);
    }

    public onUpdate(): void {
        const {resources, loopTiming} = this.world, look = resources.get(JobLook);
        if (!this._glint.exists || !this._pipe.exists) {
            if (!this._glint.exists) this._glint.spawn(requirePrefab(look.glintPrefab, GLINT_PREFAB_FIELD, JOB_LOOK_FILE));
            if (!this._pipe.exists) this._pipe.spawn(requirePrefab(look.loosePipePrefab, LOOSE_PIPE_PREFAB_FIELD, JOB_LOOK_FILE));
            return;
        }
        const chase = this.entityManager.getComponent<GlintChase>(ownWorkerIn(this.world, this._workers), GlintChase);
        const heap = chase === undefined || chase.heap === NO_HEAP ? undefined : resources.getOrCreate(WorkSpots).numbered(chase.heap);
        this.showGlint(chase, heap, look.glint, gatherTicksOf(resources.get(JobsConfig).gathering, MS_PER_SECOND / loopTiming.tickDeltaMs));
        this.showLoosePipe(chase, heap, look);
    }

    private showGlint(chase: Readonly<GlintChase> | undefined, heap: PlacedSpot | undefined, look: GlintLook, ticks: GatherTicks): void {
        const age = chase === undefined ? Number.NaN : this.world.resources.get(PredictionTick).tick - chase.shownTick;
        if (chase === undefined || heap === undefined || !(age >= 0 && age <= ticks.lingers)) {
            this.draw(this._stars, HIDDEN, FULL_SIZE, look.rgb);
            this.draw(this._rings, HIDDEN, FULL_SIZE, look.rgb);
            return;
        }
        const {x, y} = glintFromHeap(chase, heap.coreUnits), isBest = Math.abs(age - ticks.best) <= ticks.perfectWithin, rgb = isBest ? look.bestRgb : look.rgb;
        this.place(this._glint.entity, heap.x + x, heap.y + y);
        const grown = Math.min(FULL_SIZE, age / Math.max(FULL_SIZE, ticks.appears)), fades = age > ticks.best + ticks.perfectWithin ? (ticks.lingers - age) / (ticks.lingers - ticks.best - ticks.perfectWithin) : SHOWN;
        const beat = isBest ? look.bestScale : FULL_SIZE + look.twinkle * Math.sin(age / ticks.appears * HALF_TURN_RAD);
        this.draw(this._stars, Math.max(look.leastOpacity, fades), grown * beat, rgb);
        const closing = Math.max(HIDDEN, (ticks.best - age) / ticks.best);
        this.draw(this._rings, age > ticks.best + ticks.perfectWithin ? HIDDEN : SHOWN, FULL_SIZE + closing * look.ringGrows, rgb);
    }

    private showLoosePipe(chase: Readonly<GlintChase> | undefined, heap: PlacedSpot | undefined, look: JobLook): void {
        const sprite = this.entityManager.getComponent<Sprite>(this._pipe.entity, Sprite), loosened = heap === undefined || this.entityManager.getComponent<Station>(heap.entity, Station) !== undefined ? HIDDEN : (chase?.loosened ?? HIDDEN) / this.world.resources.get(JobsConfig).gathering.loosensPiece;
        if (sprite === undefined) return;
        sprite.opacity = loosened > HIDDEN ? SHOWN : HIDDEN;
        if (heap !== undefined) this.place(this._pipe.entity, heap.x, heap.y - look.loosePipe.lowestUnits - loosened * look.loosePipe.risesUnits);
    }

    private place(entity: Entity, x: number, y: number): void {
        const position = this.entityManager.getComponent<LocalPosition>(entity, LocalPosition);
        if (position === undefined) return;
        position.x = x;
        position.y = y;
    }

    private draw(pictures: typeof this._stars | typeof this._rings, opacity: number, size: number, rgb: Sprite["tint"]): void {
        pictures.stream(PICTURE_ROWS).consume(({sprite, scale}) => {
            sprite.opacity = opacity;
            sprite.tint = rgb;
            scaleTo(scale, size);
        });
    }
}
