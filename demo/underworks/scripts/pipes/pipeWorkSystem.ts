import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {ticksOf} from "@jsengine/engine/interaction";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {SavedWorld} from "@jsengine/engine/savedWorlds";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {PipesConfig} from "../../generated/resources";
import type {PipeWorkPlan} from "../../generated/resources";
import {CaveTiles} from "../cave/caveTiles";
import {SavedCave} from "../saving/caveSavingSystem";
import {SAVED_PIPE_WORKS} from "../saving/savedPipeWorks";
import {isServing, playsAlone} from "../session";
import {NEVER_TICK, PipePart, PipePlace, PipeShape, PipeWork, PipeWorkSite, PipeWorkStage} from "./pipeComponents";
import {plannedPipesOf} from "./pipeWorkPlan";
import {steamFlowOf} from "./steamFlow";

export const PIPES_CONFIG_FILE = "assets/pipes.asset.json";

const SITE_ROWS = {read: {site: PipeWorkSite, position: LocalPosition}};
const WORK_ROWS = {write: {work: PipeWork}};
const PLACE_ROWS = {read: {place: PipePlace}};
const WITH_ENTITIES = {includeEntity: true} as const;
const NOT_FOUND = -1;
const LOCKED = true;
const NO_PIECES = 0;
const LONG_AGO_TICK = 1;

interface SitePlace {
    readonly x: number;
    readonly y: number;
}

export class PipeWorkSystem extends System {
    private readonly _sites = this.createEntityQuery([PipeWorkSite, LocalPosition]);
    private readonly _works = this.createEntityQuery([PipeWork]);
    private readonly _places = this.createEntityQuery([PipePlace]);
    private readonly _siteOf = new Map<number, SitePlace>();
    private readonly _built = new Set<Entity>();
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
        this.requireResourceForUpdate(SavedCave);
        this.requireAnyForUpdate(this._sites);
    }

    public onUpdate(): void {
        if (!isServing(this.world) && !playsAlone(this.world)) return;
        this._sites.stream(SITE_ROWS, WITH_ENTITIES).consume(({entity, site, position}) => this.build(entity, site.work, position));
        const tick = this.world.time.tickCount;
        this._works.stream(WORK_ROWS).consume(({work}) => work.stage === PipeWorkStage.Steaming && this.runSteam(work, tick) ? undefined : Unchanged);
    }

    private build(site: Entity, id: string, {x, y}: SitePlace): void {
        if (this._built.has(site)) return;
        this._built.add(site);
        const {resources} = this.world, config = resources.get(PipesConfig), number = config.works.findIndex(work => work.id === id), buffer = commandBufferOf(this.world), spawner = resources.get(PrefabSpawner);
        if (number === NOT_FOUND) throw new Error(`${PIPES_CONFIG_FILE} has no work "${id}", only ${config.works.map(work => work.id).join(", ")}`);
        const plan = config.works[number], savedOrNone = resources.get(SavedWorld).get(SAVED_PIPE_WORKS, id), isAwake = savedOrNone?.stage === PipeWorkStage.Awake, crate = spawner.spawn(buffer, requirePrefab(config.cratePrefab, "PipesConfig.cratePrefab", PIPES_CONFIG_FILE)), cratePosition = crate.rootComponent(LocalPosition);
        this._siteOf.set(number, {x, y});
        Object.assign(crate.rootComponent(PipeWork), {work: number, stage: savedOrNone?.stage ?? PipeWorkStage.Broken, pieces: savedOrNone?.pieces ?? NO_PIECES});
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
        if (isAwake) this.openWay(plan, {x, y});
        this.keep(id, number, crate.root);
    }

    private keep(id: string, number: number, crate: Entity): void {
        this.world.resources.get(SavedWorld).follow(SAVED_PIPE_WORKS, id, () => {
            const work = this.entityManager.exists(crate) ? this.entityManager.getComponent<PipeWork>(crate, PipeWork) : undefined;
            if (work === undefined) return undefined;
            const pipes = this.placesOf(number).filter(({part, shape}) => part === PipePart.Gap && shape !== PipeShape.None).map(({column, row, shape, turns}) => ({column, row, shape, turns}));
            return {stage: work.stage, pieces: work.pieces, pipes};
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
        this.openWay(config.works[work.work], this._siteOf.get(work.work)!);
        return true;
    }

    private openWay({bridge: {leftUnits, topUnits, widthUnits, heightUnits, tile}}: PipeWorkPlan, {x, y}: SitePlace): void {
        const tiles = this.world.resources.getOrCreate(CaveTiles);
        if (tiles.find(this.world)) tiles.pave(this.world, x + leftUnits, y + topUnits, widthUnits, heightUnits, tile);
    }
}
