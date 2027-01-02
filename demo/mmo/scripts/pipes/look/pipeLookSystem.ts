import {BeforeTranslationSystemGroup, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {InteractionSpot, Interactor} from "@jsengine/engine/interaction";
import {Vec3} from "@jsengine/engine/math";
import {GhostOwner, PredictedSimulationGroup, PredictionTick} from "@jsengine/engine/network";
import {particlesOf} from "@jsengine/engine/particles";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {JobsConfig, PipeLooks, PipesConfig} from "../../../generated/resources";
import {Worker} from "../../jobs/jobComponents";
import {jobOf} from "../../jobs/jobList";
import {ownWorkerIn} from "../../jobs/look/ownWorker";
import {playHeard} from "../../jobs/look/strikeEffects";
import {LAYS_PIPES} from "../layPipesSystem";
import {NEVER_TICK, PipeHand, PipePart, PipePlace, PipeShape} from "../pipeComponents";
import {laidPipeAt} from "../pipePlaces";
import type {LaidPipe} from "../pipePlaces";
import {steamFlowOf} from "../steamFlow";
import type {PipeCell, SteamLeak} from "../steamFlow";
import {NOT_SEEN_YET, PipeLook} from "./pipeLookComponents";
import {pipePicture} from "./pipePictures";

const PLACE_ROWS = {read: {place: PipePlace, position: LocalPosition}, write: {look: PipeLook, sprite: Sprite}};
const WITH_ENTITIES = {includeEntity: true} as const;
const JUST_NOW_MS = 0;
const SHOWN = 1;
const ONE_TURN = 1;
const HALF = 0.5;
const STEAM_DEPTH = 0.3;
const NO_PUFF_MS = 0;

interface SeenCell extends PipeCell {
    readonly place: Readonly<PipePlace>;
    readonly look: PipeLook;
    readonly x: number;
    readonly y: number;
}

export class PipeLookSystem extends System {
    private readonly _places = this.createEntityQuery([PipePlace, PipeLook, Sprite, LocalPosition]);
    private readonly _workers = this.createEntityQuery([Worker, GhostOwner]);
    private readonly _cells: SeenCell[] = [];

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
        this.requireResourceForUpdate(PipeLooks);
        this.requireResourceForUpdate(PipesConfig);
        this.requireResourceForUpdate(JobsConfig);
        this.requireAnyForUpdate(this._places);
    }

    public onUpdate(): void {
        const {resources, loopTiming} = this.world, looks = resources.get(PipeLooks), entities = this.entityManager, own = ownWorkerIn(this.world, this._workers);
        const hand = entities.getComponent<PipeHand>(own, PipeHand), ear = entities.getComponent<LocalPosition>(own, LocalPosition), tick = resources.getOrCreate(PredictionTick).tick, aimed = this.aimedGap(own);
        this._cells.length = 0;
        this._places.stream(PLACE_ROWS, WITH_ENTITIES).consume(({entity, place, position: {x, y}, look, sprite}) => {
            const laid = laidPipeAt(place, hand), isEmpty = laid.shape === PipeShape.None, heard = {isOwn: laid === hand, distanceUnits: ear === undefined ? Number.POSITIVE_INFINITY : Math.hypot(x - ear.x, y - ear.y)};
            look.sinceChangeMs += loopTiming.tickDeltaMs;
            if (laid.changedTick > look.seenTick) {
                if (look.seenTick !== NOT_SEEN_YET) {
                    look.sinceChangeMs = JUST_NOW_MS;
                    playHeard(this.world, looks.sounds.pipeLaid, heard);
                    particlesOf(this.world).burst(looks.laidEffect, x, y, STEAM_DEPTH);
                }
                look.seenTick = laid.changedTick;
            }
            this.draw(sprite, place, laid, look, entity === aimed && isEmpty ? hand : undefined, looks);
            const isAimed = entity === aimed && place.part === PipePart.Gap && !isEmpty;
            sprite.tint = isAimed ? looks.aimedRgb : place.steamTick !== NEVER_TICK && place.steamTick <= tick ? looks.steamRgb : looks.coldRgb;
            const spot = entities.getComponent<InteractionSpot>(entity, InteractionSpot);
            if (spot !== undefined && place.part === PipePart.Gap) spot.action = isEmpty ? looks.placeWord : looks.turnWord;
            this._cells.push({column: place.column, row: place.row, part: place.part, shape: laid.shape, turns: laid.turns, place, look, x, y});
        });
        this.puffLeaks(tick, looks, ear);
    }

    private aimedGap(own: Entity): Entity {
        const worker = this.entityManager.getComponent<Worker>(own, Worker), job = worker === undefined ? undefined : jobOf(this.world.resources.get(JobsConfig), worker.job);
        return job?.activity === LAYS_PIPES ? this.entityManager.getComponent<Interactor>(own, Interactor)?.spot ?? NULL_ENTITY : NULL_ENTITY;
    }

    private draw(sprite: Sprite, {part}: Readonly<PipePlace>, laid: LaidPipe, {sinceChangeMs}: PipeLook, previewing: Readonly<PipeHand> | undefined, looks: PipeLooks): void {
        const left = Math.max(0, SHOWN - sinceChangeMs / looks.turnsMs), turns = laid.turns - ONE_TURN * left * left;
        const picture = pipePicture(looks.pictures, part, laid.shape, turns);
        const preview = previewing === undefined ? undefined : pipePicture(looks.pictures, part, previewing.chosen, previewing.turns);
        sprite.image = picture ?? preview ?? looks.pictures.gap ?? undefined;
        sprite.opacity = picture === undefined && preview !== undefined ? looks.previewOpacity : SHOWN;
    }

    private puffLeaks(tick: number, looks: PipeLooks, ear: Readonly<LocalPosition> | undefined): void {
        const {cellUnits} = this.world.resources.get(PipesConfig), leaksOf = new Map<PipeLook, SteamLeak<SeenCell>[]>();
        for (const work of new Set(this._cells.map(({place}) => place.work))) {
            for (const leak of steamFlowOf(this._cells.filter(({place}) => place.work === work)).leaks) leaksOf.set(leak.cell.look, [...leaksOf.get(leak.cell.look) ?? [], leak]);
        }
        for (const [look, leaks] of leaksOf) {
            const {place, x, y} = leaks[0].cell;
            if (place.steamTick === NEVER_TICK || place.steamTick > tick) continue;
            look.puffsInMs -= this.world.loopTiming.tickDeltaMs;
            if (look.puffsInMs > NO_PUFF_MS) continue;
            look.puffsInMs = looks.puffEveryMs;
            for (const {towards: {columns, rows}} of leaks) particlesOf(this.world).burst(looks.leakEffect, x + columns * cellUnits * HALF, y + rows * cellUnits * HALF, STEAM_DEPTH, {direction: Vec3.alloc(columns, rows, 0)});
            playHeard(this.world, looks.sounds.leak, {isOwn: false, distanceUnits: ear === undefined ? Number.POSITIVE_INFINITY : Math.hypot(x - ear.x, y - ear.y)});
        }
    }
}
