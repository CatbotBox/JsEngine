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
import {PipeWork, PipeWorkStage} from "../pipeComponents";
import {LoweredBridge, NOT_SEEN_YET, PipeWorkLook} from "./pipeLookComponents";
import {PipeLookSystem} from "./pipeLookSystem";

const PIPE_LOOKS_FILE = "assets/pipeLooks.asset.json";
const BRIDGE_PREFAB_FIELD = "PipeLooks.bridgePrefab";
const WORK_ROWS = {read: {work: PipeWork}, write: {look: PipeWorkLook}};
const BRIDGE_ROWS = {read: {bridge: LoweredBridge}, write: {position: LocalPosition, scale: LocalScale, sprite: Sprite}};
const WHOLE = 1;
const HALF = 0.5;
const LEAST_SCALE = 0.02;
const EFFECTS_DEPTH = 0.3;
const SHOWN = 1;

export class PipeWorkLookSystem extends System {
    private readonly _works = this.createEntityQuery([PipeWork, PipeWorkLook]);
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
        const world = this.world, {sounds, awakeShake, awakeRumble, awakeEffect} = world.resources.get(PipeLooks), ear = this.entityManager.getComponent<LocalPosition>(ownWorkerIn(world, this._workers), LocalPosition), site = world.resources.get(PipesConfig).works[work];
        const distanceUnits = ear === undefined ? Number.POSITIVE_INFINITY : Math.hypot(site.x - ear.x, site.y - ear.y);
        if (stage === PipeWorkStage.Steaming) playHeard(world, sounds.valve, {isOwn: false, distanceUnits});
        if (stage !== PipeWorkStage.Awake) return;
        playHeard(world, sounds.awake, {isOwn: true, distanceUnits});
        particlesOf(world).burst(awakeEffect, site.x, site.y, EFFECTS_DEPTH);
        shakeCamera(world, awakeShake);
        rumbleEveryPad(world, awakeRumble);
    }

    private hangBridge({work, stageTick}: Readonly<PipeWork>): void {
        const {resources} = this.world, {x, y, bridge: {leftUnits, topUnits, heightUnits, widthUnits}} = resources.get(PipesConfig).works[work];
        this._bridged.add(work);
        const spawned = resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), requirePrefab(resources.get(PipeLooks).bridgePrefab, BRIDGE_PREFAB_FIELD, PIPE_LOOKS_FILE));
        Object.assign(spawned.rootComponent(LoweredBridge), {startsTick: stageTick, leftUnits: x + leftUnits, widthUnits});
        spawned.rootComponent(LocalPosition).y = y + topUnits + heightUnits * HALF;
    }

    private lowerBridges(): void {
        const {resources, loopTiming} = this.world, tick = resources.getOrCreate(PredictionTick).tick, {bridgeLowersMs} = resources.get(PipeLooks);
        this._bridges.stream(BRIDGE_ROWS).consume(({bridge: {startsTick, leftUnits, widthUnits}, position, scale, sprite}) => {
            const share = Math.min(WHOLE, Math.max(0, (tick - startsTick) * loopTiming.tickDeltaMs / bridgeLowersMs)), lowered = Math.max(LEAST_SCALE, share * share);
            scale.x = lowered;
            position.x = leftUnits + widthUnits * lowered * HALF;
            sprite.opacity = SHOWN;
        });
    }
}
