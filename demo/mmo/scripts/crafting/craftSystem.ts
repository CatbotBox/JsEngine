import {System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {InteractionSystem, Interactor, ticksOf} from "@jsengine/engine/interaction";
import {itemKindsOf, Items} from "@jsengine/engine/items";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {ActionInput, actionInputHeld, GhostOwner, InterpolatedGhost, PredictedSimulationGroup, PredictionTick} from "@jsengine/engine/network";
import {LocalPosition} from "@jsengine/engine/translation";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";
import {CraftingConfig, JobsConfig} from "../../generated/resources";
import {tellRefusal} from "../belongings/notices";
import {belongingsOf} from "../belongings/ownBelongings";
import {GroundTool} from "../diggers/diggerComponents";
import {facingAlong} from "../diggers/diggerWalkSystem";
import {CRAFTS, GatherSystem, momentAt, recordStrike} from "../jobs/gatherSystem";
import {gatherTicksOf, stepRhythm} from "../jobs/glintChase";
import {GlintChase, NOTHING_GAINED, Strike, StrikeResult, Worker} from "../jobs/jobComponents";
import {jobOf} from "../jobs/jobList";
import {WorkSpots} from "../jobs/workSpots";
import {steamHelps} from "../pipes/steamHelp";
import {isServing, playsAlone} from "../session";
import {afterBlow} from "./craft";
import {CraftWork, Station} from "./craftComponents";
import {chosenOf, finish, missingAt, workAt} from "./stationWork";
import type {StationWork} from "./stationWork";
import {wearAll, WornPlace} from "./tools";
import type {Belongings} from "./tools";

const WORKER_ROWS = {read: {interactor: Interactor, owner: GhostOwner, input: ActionInput, worker: Worker, position: LocalPosition}, write: {chase: GlintChase, strike: Strike, craft: CraftWork, tool: GroundTool}};
const WITH_ENTITIES = {includeEntity: true} as const;
const NEXT = 1;
const WHOLE = 1;
const NOTHING_DONE = 0;
const NO_BONUS = 0;
const BLOW_BONUS = "blow";

export class CraftSystem extends System {
    private readonly _workers = this.createEntityQuery([Interactor, GhostOwner, ActionInput, Worker, LocalPosition, GlintChase, Strike, CraftWork, GroundTool], [InterpolatedGhost]);
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [InteractionSystem, GatherSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(JobsConfig);
        this.requireResourceForUpdate(CraftingConfig);
        this.requireAnyForUpdate(this._workers);
        this._actions = projectInputActionsOf(this.world);
    }

    public onUpdate(): void {
        const {resources, loopTiming} = this.world, jobs = resources.get(JobsConfig), config = resources.get(CraftingConfig), {tick} = resources.get(PredictionTick), spots = resources.getOrCreate(WorkSpots), kinds = itemKindsOf(this.world);
        const ticksPerSecond = MS_PER_SECOND / loopTiming.tickDeltaMs, rules = jobs.gathering, ticks = gatherTicksOf(rules, ticksPerSecond);
        this._workers.stream(WORKER_ROWS, WITH_ENTITIES).consume(({entity, interactor, owner, input, worker, position, chase, strike, craft, tool}) => {
            const choosesNow = actionInputHeld(input, this._actions.choose), chooses = choosesNow && !craft.wasChoosing, job = jobOf(jobs, worker.job);
            craft.wasChoosing = choosesNow;
            if (job?.activity !== CRAFTS) return;
            const station = this.entityManager.getComponent<Station>(interactor.spot, Station), belongings = belongingsOf(this.world, entity);
            const works = station === undefined || belongings === undefined ? [] : workAt(station.kind, config, belongings, kinds);
            if (chooses && works.length > 0) {
                craft.recipe = (Math.min(craft.recipe, works.length - NEXT) + NEXT) % works.length;
                craft.done = NOTHING_DONE;
            }
            const work = chosenOf(works, craft.recipe), isReady = work !== undefined && belongings !== undefined && missingAt(work, belongings) === undefined, spot = isReady ? spots.at(interactor.spot) : undefined;
            const struck = stepRhythm(chase, momentAt(tick, spot, interactor, position), rules, ticks);
            if (struck === undefined || spot === undefined || work === undefined || belongings === undefined) return;
            const isPerfect = struck.result === StrikeResult.Perfect, hammer = kinds.kindOf(belongings.worn.at(belongings.worn.placeNamed(WornPlace.Hand)).kind)?.numberOf(BLOW_BONUS) ?? NO_BONUS;
            const blow = Math.round((config.blow + hammer) * (WHOLE + (isPerfect ? job.bestBonus : NO_BONUS) + (steamHelps(this.world, CRAFTS) ? config.steamBonus : NO_BONUS))), {done, isFinished} = afterBlow(craft.done, blow, work.recipe);
            craft.done = done;
            tool.facing = facingAlong(spot.x - position.x, spot.y - position.y);
            recordStrike(strike, struck, spot, tick, ticksOf(isPerfect ? rules.standsAfterPerfectMs : rules.standsAfterStrikeMs, ticksPerSecond), isFinished ? kinds.indexOf(work.repairs?.kind ?? work.recipe.makes) : NOTHING_GAINED);
            if (isServing(this.world) || playsAlone(this.world)) this.settle(owner.connectionId, belongings, work, isFinished);
        });
    }

    private settle(connectionId: number, belongings: Belongings, work: StationWork, isFinished: boolean): void {
        const items = this.world.resources.tryGet(Items);
        if (items === undefined || !items.isOpen(belongings.bag)) return;
        tellRefusal(this.world, connectionId, items.together(() => (isFinished ? finish(items, work, belongings) : undefined) ?? wearAll(items, belongings.worn)));
    }
}
