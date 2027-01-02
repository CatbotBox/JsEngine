import {CameraShakeSystem, shakeCamera} from "@jsengine/engine/cameraControllers/2d";
import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {rumbleEveryPad} from "@jsengine/engine/input";
import {GhostOwner, PredictionTick} from "@jsengine/engine/network";
import {particlesOf} from "@jsengine/engine/particles";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition, LocalScale} from "@jsengine/engine/translation";
import {PipeLooks, PipesConfig} from "../../../generated/resources";
import {Worker} from "../../jobs/jobComponents";
import {ownWorkerIn} from "../../jobs/look/ownWorker";
import {playHeard} from "../../jobs/look/strikeEffects";
import {PipeWork, PipeWorkSite, PipeWorkStage} from "../pipeComponents";
import {LoweredBridge, NOT_SEEN_YET, PipeWorkLook} from "./pipeLookComponents";
import {PipeLookSystem} from "./pipeLookSystem";

const PIPE_LOOKS_FILE = "assets/pipeLooks.asset.json";
const BRIDGE_PREFAB_FIELD = "PipeLooks.bridgePrefab";
const WORK_ROWS = {read: {work: PipeWork}, write: {look: PipeWorkLook}};
const SITE_ROWS = {read: {site: PipeWorkSite, position: LocalPosition}};
const BRIDGE_ROWS = {read: {bridge: LoweredBridge}, write: {position: LocalPosition, scale: LocalScale, sprite: Sprite}};
const WHOLE = 1;
const HALF = 0.5;
const LEAST_SCALE = 0.02;
const EFFECTS_DEPTH = 0.3;
const SHOWN = 1;

export class PipeWorkLookSystem extends System {
    private readonly _works = this.createEntityQuery([PipeWork, PipeWorkLook]);
    private readonly _sites = this.createEntityQuery([PipeWorkSite, LocalPosition]);
    private readonly _bridges = this.createEntityQuery([LoweredBridge, LocalPosition, LocalScale, Sprite]);
    private readonly _workers = this.createEntityQuery([Worker, GhostOwner]);
    private readonly _bridged = new Set<number>();

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [PipeLookSystem];
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [CameraShakeSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(PipeLooks);
        this.requireResourceForUpdate(PipesConfig);
        this.requireAnyForUpdate(this._works);
        this.requireAnyForUpdate(this._bridges);
    }

    public onUpdate(): void {
        this._works.stream(WORK_ROWS).consume(({work, look}) => {
            const isNews = look.seenStageTick !== NOT_SEEN_YET && look.seenStageTick !== work.stageTick;
            if (isNews) this.celebrate(work);
            if (work.stage === PipeWorkStage.Awake && !this._bridged.has(work.work)) this.hangBridge(work);
            look.seenStageTick = work.stageTick;
        });
        this.lowerBridges();
    }

    private celebrate({work, stage}: Readonly<PipeWork>): void {
        const world = this.world, {sounds, awakeShake, awakeRumble, awakeEffect} = world.resources.get(PipeLooks), ear = this.entityManager.getComponent<LocalPosition>(ownWorkerIn(world, this._workers), LocalPosition), site = this.siteOf(work);
        const distanceUnits = ear === undefined || site === undefined ? Number.POSITIVE_INFINITY : Math.hypot(site.x - ear.x, site.y - ear.y);
        if (stage === PipeWorkStage.Steaming) playHeard(world, sounds.valve, {isOwn: false, distanceUnits});
        if (stage !== PipeWorkStage.Awake || site === undefined) return;
        playHeard(world, sounds.awake, {isOwn: true, distanceUnits});
        particlesOf(world).burst(awakeEffect, site.x, site.y, EFFECTS_DEPTH);
        shakeCamera(world, awakeShake);
        rumbleEveryPad(world, awakeRumble);
    }

    private siteOf(number: number): {readonly x: number, readonly y: number} | undefined {
        const id = this.world.resources.get(PipesConfig).works[number]?.id;
        let found: {readonly x: number, readonly y: number} | undefined;
        this._sites.stream(SITE_ROWS).consume(({site, position: {x, y}}) => {
            if (site.work === id) found = {x, y};
        });
        return found;
    }

    private hangBridge({work, stageTick}: Readonly<PipeWork>): void {
        const {resources} = this.world, site = this.siteOf(work);
        if (site === undefined) return;
        this._bridged.add(work);
        const {leftUnits, topUnits, widthUnits, heightUnits} = resources.get(PipesConfig).works[work].bridge, spawned = resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), requirePrefab(resources.get(PipeLooks).bridgePrefab, BRIDGE_PREFAB_FIELD, PIPE_LOOKS_FILE));
        Object.assign(spawned.rootComponent(LoweredBridge), {work, startsTick: stageTick, topUnits: site.y + topUnits, heightUnits});
        spawned.rootComponent(LocalPosition).x = site.x + leftUnits + widthUnits * HALF;
    }

    private lowerBridges(): void {
        const {resources, loopTiming} = this.world, tick = resources.getOrCreate(PredictionTick).tick, {bridgeLowersMs} = resources.get(PipeLooks);
        this._bridges.stream(BRIDGE_ROWS).consume(({bridge: {startsTick, topUnits, heightUnits}, position, scale, sprite}) => {
            const share = Math.min(WHOLE, Math.max(0, (tick - startsTick) * loopTiming.tickDeltaMs / bridgeLowersMs)), lowered = Math.max(LEAST_SCALE, share * share);
            scale.y = lowered;
            position.y = topUnits + heightUnits * lowered * HALF;
            sprite.opacity = SHOWN;
        });
    }
}
