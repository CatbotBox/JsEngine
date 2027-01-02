import {CameraShakeSystem} from "@jsengine/engine/cameraControllers/2d";
import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, PredictedSimulationGroup} from "@jsengine/engine/network";
import {pixelTextImage, Sprite} from "@jsengine/engine/rendering/2d";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {JobLook, JobsConfig} from "../../../generated/resources";
import {DiggerPose} from "../../diggers/diggerComponents";
import {DiggerPoseSystem, facingAlong} from "../../diggers/diggerPoseSystem";
import {HeapPlaces} from "../heapPlaces";
import type {HeapPlace} from "../heapPlaces";
import {GlintChase, Strike, StrikeResult, Worker} from "../jobComponents";
import {FlyingPiece, GainText, HeapLook, NOT_SEEN_YET, WorkLook} from "./lookComponents";
import {ownWorkerIn} from "./ownWorker";
import {playHeard, playStrike, strikeLookOf} from "./strikeEffects";

const JOB_LOOK_FILE = "assets/jobLook.asset.json";
const FLYING_PIECE_FIELD = "JobLook.flyingPiecePrefab";
const GAIN_TEXT_FIELD = "JobLook.gainTextPrefab";
const WORKER_ROWS = {read: {worker: Worker, strike: Strike, chase: GlintChase, position: LocalPosition}, write: {look: WorkLook}};
const WITH_ENTITIES = {includeEntity: true} as const;
const JUST_NOW_MS = 0;
const FULL_SHARE = 1;
const EDGE_UNITS = 1;

export class StrikeEffectsSystem extends System {
    private readonly _workers = this.createEntityQuery([Worker, Strike, GlintChase, LocalPosition, WorkLook]);
    private readonly _owners = this.createEntityQuery([Worker, GhostOwner]);
    private _own: Entity = NULL_ENTITY;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup, DiggerPoseSystem];
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [CameraShakeSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(JobsConfig);
        this.requireResourceForUpdate(JobLook);
        this.requireAnyForUpdate(this._workers);
    }

    public onUpdate(): void {
        const world = this.world, tickMs = world.loopTiming.tickDeltaMs;
        this._own = ownWorkerIn(world, this._owners);
        const ear = this.entityManager.getComponent<LocalPosition>(this._own, LocalPosition);
        this._workers.stream(WORKER_ROWS, WITH_ENTITIES).consume(({entity, worker, strike, chase, position, look}) => {
            const isNew = look.seenStrikeTick === NOT_SEEN_YET, heard = {isOwn: entity === this._own, distanceUnits: ear === undefined ? Number.POSITIVE_INFINITY : Math.hypot(position.x - ear.x, position.y - ear.y)};
            look.sinceStrikeMs += tickMs;
            if (!isNew && worker.job !== look.seenJob) playHeard(world, world.resources.get(JobLook).sounds.toolTaken, heard);
            if (!isNew && strike.tick > look.seenStrikeTick) {
                look.sinceStrikeMs = JUST_NOW_MS;
                playStrike(world, strike, heard, chase.streak);
                const heap = this.heapStruckBy(strike);
                if (heap !== undefined) this.shakeHeap(entity, heap, position);
                if (strike.freedPiece) this.freePiece(entity, strike);
                if (heard.isOwn && heap !== undefined) this.showGain(strike, heap);
            }
            look.seenStrikeTick = Math.max(look.seenStrikeTick, strike.tick);
            look.seenJob = worker.job;
        });
    }

    private heapStruckBy({x, y}: Readonly<Strike>): HeapPlace | undefined {
        return this.world.resources.getOrCreate(HeapPlaces).all.find(heap => Math.hypot(heap.x - x, heap.y - y) <= heap.coreUnits + EDGE_UNITS);
    }

    private shakeHeap(worker: Entity, {entity, x, y}: HeapPlace, from: Readonly<LocalPosition>): void {
        const look = this.entityManager.getComponent<HeapLook>(entity, HeapLook), pose = this.entityManager.getComponent<DiggerPose>(worker, DiggerPose);
        if (look !== undefined) look.sinceHitMs = JUST_NOW_MS;
        if (pose !== undefined) pose.facing = facingAlong(x - from.x, y - from.y);
    }

    private freePiece(owner: Entity, {x, y}: Readonly<Strike>): void {
        const {resources} = this.world, prefab = requirePrefab(resources.get(JobLook).flyingPiecePrefab, FLYING_PIECE_FIELD, JOB_LOOK_FILE);
        const spawned = resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), prefab), position = spawned.rootComponent(LocalPosition);
        Object.assign(spawned.rootComponent(FlyingPiece), {owner, fromX: x, fromY: y});
        position.x = x;
        position.y = y;
    }

    private showGain({result}: Readonly<Strike>, {x, y}: HeapPlace): void {
        const {resources} = this.world, look = resources.get(JobLook), {scrapEachStrike} = resources.get(JobsConfig).gathering, {gainRgb} = strikeLookOf(look, result);
        const job = resources.get(JobsConfig).jobs[this.entityManager.getComponent<Worker>(this._own, Worker)!.job - FULL_SHARE];
        const gained = Math.round(scrapEachStrike * (result === StrikeResult.Perfect ? FULL_SHARE + job.bestBonus : FULL_SHARE));
        const spawned = resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), requirePrefab(look.gainTextPrefab, GAIN_TEXT_FIELD, JOB_LOOK_FILE)), position = spawned.rootComponent(LocalPosition);
        spawned.rootComponent(Sprite).image = pixelTextImage(`+${gained}`, {color: gainRgb, outlineColor: look.outlineRgb, pixelsPerUnit: look.textPixelsPerUnit});
        spawned.rootComponent(GainText).ageMs = JUST_NOW_MS;
        position.x = x;
        position.y = y - look.gainText.startsAboveUnits;
    }
}
