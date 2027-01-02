import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {ticksOf} from "@jsengine/engine/interaction";
import {MS_PER_SECOND, seededRandomOf} from "@jsengine/engine/math";
import {ItemContainer, Items} from "@jsengine/engine/items";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {SavedWorld} from "@jsengine/engine/savedWorlds";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {PipesConfig} from "../../generated/resources";
import type {PipeWorkPlan} from "../../generated/resources";
import {ItemId} from "../belongings/itemNames";
import {LandTiles} from "../land/landTiles";
import {SavedLand} from "../saving/landSavingSystem";
import {SAVED_PIPE_WORKS} from "../saving/savedPipeWorks";
import {isServing, playsAlone} from "../session";
import {pipesToBreak} from "./pipeBreaking";
import {NEVER_TICK, PipePart, PipePlace, PipeShape, PipeWork, PipeWorkStage} from "./pipeComponents";
import {plannedPipesOf} from "./pipeWorkPlan";
import {steamFlowOf} from "./steamFlow";

export const PIPES_CONFIG_FILE = "assets/pipes.asset.json";

const WORK_ROWS = {write: {work: PipeWork}};
const PLACE_ROWS = {read: {place: PipePlace}};
const WITH_ENTITIES = {includeEntity: true} as const;
const NO_TILE = "";
const LOCKED = true;
const OPEN_FOR_WORK = false;
const NOT_OPENED = false;
const HAS_OPENED = true;
const NOT_TURNED = 0;
const ANY_SEED = undefined;
const NO_PIECES = 0;
const LONG_AGO_TICK = 1;

export class PipeWorkSystem extends System {
    private readonly _works = this.createEntityQuery([PipeWork]);
    private readonly _places = this.createEntityQuery([PipePlace]);
    private _isBuilt = false;
    private readonly _tightSinceTick = new Map<number, number>();

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(PipesConfig);
        this.requireResourceForUpdate(SavedWorld);
        this.requireResourceForUpdate(SavedLand);
        this.requireResourceForUpdate(Items);
    }

    public onUpdate(): void {
        if (!isServing(this.world) && !playsAlone(this.world)) return;
        if (!this._isBuilt) this.world.resources.get(PipesConfig).works.forEach((plan, number) => this.build(plan, number));
        this._isBuilt = true;
        const tick = this.world.time.tickCount;
        const counted = this.countPieces();
        this._works.stream(WORK_ROWS).consume(({work}) => {
            const pieces = counted.get(work.work) ?? NO_PIECES, hasChanged = work.pieces !== pieces;
            work.pieces = pieces;
            return work.stage === PipeWorkStage.Steaming && this.runSteam(work, tick) || work.stage === PipeWorkStage.Awake && this.wearsOut(work, tick) || hasChanged ? undefined : Unchanged;
        });
    }

    private build(plan: PipeWorkPlan, number: number): void {
        const {resources} = this.world, config = resources.get(PipesConfig), {id, x, y} = plan, buffer = commandBufferOf(this.world), spawner = resources.get(PrefabSpawner);
        const savedOrNone = resources.get(SavedWorld).get(SAVED_PIPE_WORKS, id), isAwake = savedOrNone?.stage === PipeWorkStage.Awake;
        const crate = spawner.spawn(buffer, requirePrefab(config.cratePrefab, "PipesConfig.cratePrefab", PIPES_CONFIG_FILE)), cratePosition = crate.rootComponent(LocalPosition);
        Object.assign(crate.rootComponent(PipeWork), {work: number, stage: savedOrNone?.stage ?? PipeWorkStage.Broken, pieces: NO_PIECES, hasOpened: savedOrNone?.hasOpened ?? NOT_OPENED, stageTick: savedOrNone === undefined ? NEVER_TICK : this.world.time.tickCount});
        cratePosition.x = x + plan.crateXUnits;
        cratePosition.y = y + plan.crateYUnits;
        for (const {column, row, xUnits, yUnits, part, shape, turns} of plannedPipesOf(plan, config.letters, config.cellUnits)) {
            const prefab = part === PipePart.Gap ? config.gapPrefab : part === PipePart.Valve ? config.valvePrefab : config.fixedPrefab;
            const pipe = spawner.spawn(buffer, requirePrefab(prefab, "PipesConfig.gapPrefab, valvePrefab or fixedPrefab", PIPES_CONFIG_FILE)), position = pipe.rootComponent(LocalPosition);
            const kept = part === PipePart.Gap ? savedOrNone?.pipes.find(each => each.column === column && each.row === row) : undefined;
            Object.assign(pipe.rootComponent(PipePlace), {work: number, column, row, part, shape: kept?.shape ?? shape, turns: kept?.turns ?? turns, isLocked: part !== PipePart.Gap || isAwake, steamTick: isAwake ? LONG_AGO_TICK : NEVER_TICK});
            position.x = x + xUnits;
            position.y = y + yUnits;
        }
        if (savedOrNone?.hasOpened === true) this.openWay(plan);
        this.keep(id, number, crate.root);
    }

    private countPieces(): ReadonlyMap<number, number> {
        const items = this.world.resources.get(Items), pieces = new Map<number, number>();
        this._works.stream({read: {work: PipeWork}}, WITH_ENTITIES).consume(({entity, work}) => {
            const crate = this.entityManager.getComponent<ItemContainer>(entity, ItemContainer);
            if (crate === undefined) return;
            if (!items.isOpen(crate)) items.open(crate, `crate/${this.world.resources.get(PipesConfig).works[work.work].id}`);
            pieces.set(work.work, crate.countOf(ItemId.PipePiece));
        });
        return pieces;
    }

    private keep(id: string, number: number, crate: Entity): void {
        this.world.resources.get(SavedWorld).follow(SAVED_PIPE_WORKS, id, () => {
            const work = this.entityManager.exists(crate) ? this.entityManager.getComponent<PipeWork>(crate, PipeWork) : undefined;
            if (work === undefined) return undefined;
            const pipes = this.placesOf(number).filter(({part, shape}) => part === PipePart.Gap && shape !== PipeShape.None).map(({column, row, shape, turns}) => ({column, row, shape, turns}));
            return {stage: work.stage, hasOpened: work.hasOpened, pipes};
        });
    }

    private placesOf(number: number): readonly PipePlace[] {
        const entities: Entity[] = [];
        this._places.stream(PLACE_ROWS, WITH_ENTITIES).consume(({entity, place}) => {
            if (place.work === number) entities.push(entity);
        });
        return entities.map(entity => this.entityManager.getComponent<PipePlace>(entity, PipePlace)!);
    }

    private runSteam(work: PipeWork, tick: number): boolean {
        const config = this.world.resources.get(PipesConfig), ticksPerSecond = MS_PER_SECOND / this.world.loopTiming.tickDeltaMs, ticksEachPipe = ticksOf(config.steamEachPipeMs, ticksPerSecond);
        const places = this.placesOf(work.work), flow = steamFlowOf(places), reached = new Map(flow.reached.map(({cell, cameFrom}) => [cell, cameFrom]));
        for (const place of places) if (!reached.has(place) && place.steamTick !== NEVER_TICK) place.steamTick = NEVER_TICK;
        for (const [place, cameFrom] of reached) {
            if (place.steamTick === NEVER_TICK) place.steamTick = Math.max(tick, cameFrom?.steamTick ?? tick) + ticksEachPipe;
        }
        const isTight = flow.reachesEveryInlet && flow.leaks.length === 0 && places.every(({part, steamTick}) => part !== PipePart.Inlet || (steamTick !== NEVER_TICK && steamTick <= tick));
        if (!isTight) {
            this._tightSinceTick.delete(work.work);
            return false;
        }
        const since = this._tightSinceTick.get(work.work) ?? tick;
        this._tightSinceTick.set(work.work, since);
        if (tick - since < ticksOf(config.staysTightMs, ticksPerSecond)) return false;
        for (const place of places) if (!place.isLocked) place.isLocked = LOCKED;
        work.stage = PipeWorkStage.Awake;
        work.stageTick = tick;
        if (!work.hasOpened) this.openWay(config.works[work.work]);
        work.hasOpened = HAS_OPENED;
        return true;
    }

    private wearsOut(work: PipeWork, tick: number): boolean {
        const {breaksAfterMs, breaksPipes} = this.world.resources.get(PipesConfig).works[work.work], ticksPerSecond = MS_PER_SECOND / this.world.loopTiming.tickDeltaMs;
        if (tick - work.stageTick < ticksOf(breaksAfterMs, ticksPerSecond)) return false;
        const random = seededRandomOf(this.world, ANY_SEED), places = this.placesOf(work.work);
        for (const place of places) if (place.part === PipePart.Gap) place.isLocked = OPEN_FOR_WORK;
        for (const place of pipesToBreak(places, breaksPipes, length => random.indexBelow(length))) {
            place.shape = PipeShape.None;
            place.turns = NOT_TURNED;
            place.changedTick = tick;
            place.steamTick = NEVER_TICK;
        }
        this._tightSinceTick.delete(work.work);
        work.stage = PipeWorkStage.Steaming;
        work.stageTick = tick;
        return true;
    }

    private openWay({x, y, bridge: {leftUnits, topUnits, widthUnits, heightUnits, tile}}: PipeWorkPlan): void {
        if (tile === NO_TILE) return;
        const tiles = this.world.resources.getOrCreate(LandTiles);
        if (tiles.find(this.world)) tiles.pave(this.world, x + leftUnits, y + topUnits, widthUnits, heightUnits, tile);
    }
}
