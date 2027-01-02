import {SpriteAnimator} from "@jsengine/engine/animation";
import {CameraShakeSystem, shakeCamera} from "@jsengine/engine/cameraControllers/2d";
import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {rumbleEveryPad} from "@jsengine/engine/input";
import {GhostOwner, PredictionTick} from "@jsengine/engine/network";
import {particlesOf} from "@jsengine/engine/particles";
import {Sprite, spriteImageRegion} from "@jsengine/engine/rendering/2d";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition, LocalScale} from "@jsengine/engine/translation";
import {PipeLooks, PipesConfig} from "../../../generated/resources";
import {Worker} from "../../jobs/jobComponents";
import {ownWorkerIn} from "../../jobs/look/ownWorker";
import {playHeard} from "../../jobs/look/strikeEffects";
import {NEVER_TICK, PipeWork, PipeWorkStage} from "../pipeComponents";
import {LoweredBridge, NOT_SEEN_YET, PipeWorkLook, RolledShutter, WorkMachine} from "./pipeLookComponents";
import {PipeLookSystem} from "./pipeLookSystem";

const PIPE_LOOKS_FILE = "assets/pipeLooks.asset.json";
const BRIDGE_PREFAB_FIELD = "PipeLooks.bridgePrefab";
const WORK_ROWS = {read: {work: PipeWork}, write: {look: PipeWorkLook}};
const BRIDGE_ROWS = {read: {bridge: LoweredBridge}, write: {position: LocalPosition, scale: LocalScale, sprite: Sprite}};
const PICTURE_ROWS = {read: {sprite: Sprite, position: LocalPosition}};
const SHUTTER_ROWS = {read: {shutter: RolledShutter}, write: {position: LocalPosition, sprite: Sprite}};
const MACHINE_ROWS = {read: {machine: WorkMachine}, write: {animator: SpriteAnimator}};
const ROLL_STEP_PX = 4;
const LAST_PX = 1;
const WITH_ENTITIES = {includeEntity: true} as const;
const SHUTTER_WITHIN_UNITS = 40;
const WHOLE = 1;
const HALF = 0.5;
const LEAST_SCALE = 0.02;
const EFFECTS_DEPTH = 0.3;
const SHOWN = 1;

export class PipeWorkLookSystem extends System {
    private readonly _works = this.createEntityQuery([PipeWork, PipeWorkLook]);
    private readonly _bridges = this.createEntityQuery([LoweredBridge, LocalPosition, LocalScale, Sprite]);
    private readonly _workers = this.createEntityQuery([Worker, GhostOwner]);
    private readonly _pictures = this.createEntityQuery([Sprite, LocalPosition]);
    private readonly _shutters = this.createEntityQuery([RolledShutter, LocalPosition, Sprite]);
    private readonly _machines = this.createEntityQuery([WorkMachine, SpriteAnimator]);
    private readonly _rolled = new Map<SpriteImage, Map<number, SpriteImage>>();
    private readonly _awake = new Set<string>();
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
        this.requireAnyForUpdate(this._shutters);
        this.requireAnyForUpdate(this._machines);
    }

    public onUpdate(): void {
        this._works.stream(WORK_ROWS).consume(({work, look}) => {
            const isNews = look.seenStageTick !== NOT_SEEN_YET && look.seenStageTick !== work.stageTick;
            if (isNews) this.celebrate(work);
            if (work.hasOpened && !this._bridged.has(work.work)) this.hangBridge(work, look.seenStageTick === NOT_SEEN_YET);
            look.seenStageTick = work.stageTick;
        });
        this.lowerBridges();
        this.rollShutters();
        this.runMachines();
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

    private hangBridge({work, stageTick}: Readonly<PipeWork>, wasOpen: boolean): void {
        const {resources} = this.world, {x, y, bridge: {leftUnits, topUnits, heightUnits, widthUnits}} = resources.get(PipesConfig).works[work];
        this._bridged.add(work);
        const startsTick = wasOpen ? NEVER_TICK : stageTick;
        if (resources.get(PipesConfig).works[work].shutter.length > 0) {
            this.rollUp(work, startsTick);
            return;
        }
        const spawned = resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), requirePrefab(resources.get(PipeLooks).bridgePrefab, BRIDGE_PREFAB_FIELD, PIPE_LOOKS_FILE));
        Object.assign(spawned.rootComponent(LoweredBridge), {startsTick, leftUnits: x + leftUnits, widthUnits});
        spawned.rootComponent(LocalPosition).y = y + topUnits + heightUnits * HALF;
    }

    private rollUp(work: number, startsTick: number): void {
        const {x, y, shutter} = this.world.resources.get(PipesConfig).works[work], buffer = commandBufferOf(this.world);
        this._pictures.stream(PICTURE_ROWS, WITH_ENTITIES).consume(({entity, sprite, position}) => {
            const {image} = sprite;
            if (image?.sourcePath === undefined || !shutter.some(name => image.sourcePath!.endsWith(name)) || Math.hypot(position.x - x, position.y - y) > SHUTTER_WITHIN_UNITS) return;
            buffer.addComponent(entity, Object.assign(new RolledShutter(), {startsTick, topUnits: position.y - image.heightUnits * HALF, whole: image}));
        });
    }

    private rollShutters(): void {
        const {resources, loopTiming} = this.world, tick = resources.getOrCreate(PredictionTick).tick, {bridgeLowersMs} = resources.get(PipeLooks);
        this._shutters.stream(SHUTTER_ROWS).consume(({shutter: {startsTick, topUnits, whole}, position, sprite}) => {
            if (whole === undefined) return Unchanged;
            const share = Math.min(WHOLE, Math.max(0, (tick - startsTick) * loopTiming.tickDeltaMs / bridgeLowersMs)), hiddenPx = Math.min(whole.sizeY - LAST_PX, Math.floor(whole.sizeY * share * share / ROLL_STEP_PX) * ROLL_STEP_PX), image = this.rolledUp(whole, hiddenPx);
            if (sprite.image === image) return Unchanged;
            sprite.image = image;
            position.y = topUnits + image.heightUnits * HALF;
            return undefined;
        });
    }

    private rolledUp(whole: SpriteImage, hiddenPx: number): SpriteImage {
        const steps = this._rolled.get(whole) ?? new Map<number, SpriteImage>(), image = hiddenPx === 0 ? whole : steps.get(hiddenPx) ?? spriteImageRegion(whole, 0, hiddenPx, whole.sizeX, whole.sizeY - hiddenPx);
        this._rolled.set(whole, steps.set(hiddenPx, image));
        return image;
    }

    private runMachines(): void {
        this._awake.clear();
        this._works.stream({read: {work: PipeWork}}).consume(({work}) => {
            if (work.stage === PipeWorkStage.Awake) this._awake.add(this.world.resources.get(PipesConfig).works[work.work].id);
        });
        this._machines.stream(MACHINE_ROWS).consume(({machine, animator}) => {
            const isRunning = this._awake.has(machine.work);
            if (animator.playing === isRunning) return Unchanged;
            animator.playing = isRunning;
            return undefined;
        });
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
