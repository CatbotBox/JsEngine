import {commandBufferOf, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, EntityManager, SystemCtor, World} from "@jsengine/engine/core";
import {lastInputDeviceOf} from "@jsengine/engine/input";
import type {InputDevice} from "@jsengine/engine/input";
import {AfterPhysicsSystemGroup, PhysicsWorld} from "@jsengine/engine/physics";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition, Parent} from "@jsengine/engine/translation";
import {formatHudText, UiText} from "@jsengine/engine/ui";
import {BoostPad, Bumper, Checkpoint, Gem, Marble, MovingPlatform} from "./components";
import {hintTextFor} from "./controlHints";
import {MarbleFlowSystem} from "./marbleFlow";
import {ConveyorBelt, FloorSurface, FloorSwitch, JumpPad, LATCHING_SWITCH_MS, Ramp, SurfaceKind, SweeperArm, SwitchGate} from "./pieceComponents";
import {markTipSeen, tipSeen} from "./progress";
import {MARBLE_CONFIG_FILE} from "./sceneFlow";
import {MarbleConfig, MarblePhase, MarbleState} from "../generated/config";
import type {MarbleTips, TipTexts} from "../generated/config";

export const MarbleTip = {
    MovingPlatform: "movingPlatform",
    Checkpoint: "checkpoint",
    Gem: "gem",
    Bumper: "bumper",
    BoostPad: "boostPad",
    Ice: "ice",
    Sand: "sand",
    Switch: "switch",
    TimedSwitch: "timedSwitch",
    Sweeper: "sweeper",
    Ramp: "ramp",
    JumpPad: "jumpPad",
    Conveyor: "conveyor",
} as const satisfies Readonly<Record<string, keyof TipTexts>>;

export type MarbleTip = typeof MarbleTip[keyof typeof MarbleTip];

export const EVERY_TIP: readonly MarbleTip[] = Object.values(MarbleTip);

const TIP_PREFAB_FIELD = "MarbleConfig.tips.prefab";
const NO_TIME_MS = 0;
const ORIGIN_UNITS = 0;
const MARBLE_ROWS = {read: {position: LocalPosition}};

function pieceTipOf(entities: EntityManager, entity: Entity): MarbleTip | undefined {
    if (entities.hasComponent(entity, MovingPlatform)) return MarbleTip.MovingPlatform;
    if (entities.hasComponent(entity, Checkpoint)) return MarbleTip.Checkpoint;
    if (entities.hasComponent(entity, Gem)) return MarbleTip.Gem;
    if (entities.hasComponent(entity, Bumper)) return MarbleTip.Bumper;
    if (entities.hasComponent(entity, BoostPad)) return MarbleTip.BoostPad;
    if (entities.hasComponent(entity, JumpPad)) return MarbleTip.JumpPad;
    if (entities.hasComponent(entity, ConveyorBelt)) return MarbleTip.Conveyor;
    const surface = entities.getComponent<FloorSurface>(entity, FloorSurface);
    if (surface !== undefined) return surface.kind === SurfaceKind.Sand ? MarbleTip.Sand : MarbleTip.Ice;
    const floorSwitch = entities.getComponent<FloorSwitch>(entity, FloorSwitch);
    if (floorSwitch !== undefined) return floorSwitch.openMs > LATCHING_SWITCH_MS ? MarbleTip.TimedSwitch : MarbleTip.Switch;
    if (entities.hasComponent(entity, SwitchGate)) return MarbleTip.Switch;
    if (entities.hasComponent(entity, SweeperArm)) return MarbleTip.Sweeper;
    return entities.hasComponent(entity, Ramp) ? MarbleTip.Ramp : undefined;
}

function tipOf(entities: EntityManager, entity: Entity): MarbleTip | undefined {
    const own = pieceTipOf(entities, entity);
    if (own !== undefined) return own;
    const parent = entities.getComponent<Parent>(entity, Parent)?.entity;
    return parent === undefined ? undefined : pieceTipOf(entities, parent);
}

function tipTextOf(tips: MarbleTips, tip: MarbleTip, device: InputDevice): string {
    const text = formatHudText(tips.texts[tip], {restart: hintTextFor(tips.controls.restart, device)});
    return formatHudText(tips.bannerText, {tip: text});
}

export function everyTipSeen(world: World): boolean {
    for (let i = 0; i < EVERY_TIP.length; i++) {
        if (!tipSeen(world, EVERY_TIP[i])) return false;
    }
    return true;
}

export function markEveryTipSeen(world: World): void {
    for (const tip of EVERY_TIP) markTipSeen(world, tip);
}

export class MarbleTipSystem extends System {
    private readonly marbles = this.createEntityQuery([Marble, LocalPosition]);
    private readonly queued: MarbleTip[] = [];
    private _current: MarbleTip | undefined;
    private _remainingMs = NO_TIME_MS;
    private _banner: Entity = NULL_ENTITY;
    private _bannerTip: MarbleTip | undefined;
    private _bannerDevice: InputDevice | undefined;
    private _marbleFound = false;
    private _marbleX = ORIGIN_UNITS;
    private _marbleY = ORIGIN_UNITS;
    private _marbleZ = ORIGIN_UNITS;

    public get currentTip(): MarbleTip | undefined {
        return this._current;
    }

    public get queuedTips(): readonly MarbleTip[] {
        return this.queued;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MarbleFlowSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
    }

    onUpdate(): void {
        const state = this.world.resources.get(MarbleState), tips = this.world.resources.get(MarbleConfig).tips;
        if (state.phase !== MarblePhase.Playing) {
            this.dropTips();
            return;
        }
        if (!state.paused) {
            this.spotPieces(tips);
            this.advance(tips);
        }
        this.present(tips, state.paused);
    }

    private spotPieces(tips: MarbleTips): void {
        if (everyTipSeen(this.world)) return;
        const physics = this.world.resources.tryGet(PhysicsWorld);
        this._marbleFound = false;
        this.marbles.stream(MARBLE_ROWS).consume(this.findMarble);
        if (physics === undefined || !this._marbleFound) return;
        const count = physics.overlapSphere(this._marbleX, this._marbleY, this._marbleZ, tips.nearUnits), hits = physics.hits, entities = this.world.entityManager;
        for (let i = 0; i < count; i++) {
            const tip = tipOf(entities, physics.entityOf(hits[i]));
            if (tip !== undefined && tip !== this._current && !this.queued.includes(tip) && !tipSeen(this.world, tip)) this.queued.push(tip);
        }
    }

    private readonly findMarble = ({position}: {position: Readonly<Pick<LocalPosition, "x" | "y" | "z">>}): void => {
        this._marbleFound = true;
        this._marbleX = position.x;
        this._marbleY = position.y;
        this._marbleZ = position.z;
    };

    private advance(tips: MarbleTips): void {
        if (this._current !== undefined) {
            this._remainingMs -= this.world.time.deltaTimeMs;
            if (this._remainingMs <= NO_TIME_MS) this._current = undefined;
        }
        const next = this._current === undefined ? this.queued.shift() : undefined;
        if (next === undefined) return;
        this._current = next;
        this._remainingMs = tips.shownMs;
        markTipSeen(this.world, next);
    }

    private present(tips: MarbleTips, paused: boolean): void {
        if (this._current === undefined || paused) {
            this.hideBanner();
            return;
        }
        const device = lastInputDeviceOf(this.world);
        if (this._banner === NULL_ENTITY) {
            const spawned = this.world.resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), requirePrefab(tips.prefab, TIP_PREFAB_FIELD, MARBLE_CONFIG_FILE));
            this._banner = spawned.root;
            spawned.rootComponent(UiText).text = tipTextOf(tips, this._current, device);
        } else if (this._bannerTip !== this._current || this._bannerDevice !== device) {
            const label = this.world.entityManager.getComponent<UiText>(this._banner, UiText);
            if (label !== undefined) label.text = tipTextOf(tips, this._current, device);
        }
        this._bannerTip = this._current;
        this._bannerDevice = device;
    }

    private hideBanner(): void {
        if (this._banner === NULL_ENTITY) return;
        if (this.world.entityManager.exists(this._banner)) commandBufferOf(this.world).destroyEntity(this._banner);
        this._banner = NULL_ENTITY;
        this._bannerTip = undefined;
    }

    private dropTips(): void {
        this.queued.length = 0;
        this._current = undefined;
        this.hideBanner();
    }
}
