import {TweenSpriteOpacitySystem, TweenSpriteTintSystem} from "@jsengine/engine/animation";
import {BeforeTranslationSystemGroup, HeldSystems, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {LifetimeSystem, MotionSystem} from "@jsengine/engine/motion";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {PhysicsSystemGroup} from "@jsengine/engine/physics";
import {TanksPhase, TanksState} from "../../generated/config";
import {Pickup, Shell, Tank} from "../components";
import {TankBot} from "../bots/tankBot";
import {TankBotSystem} from "../bots/tankBotSystem";
import {PlayerTankSystem} from "../playerTankSystem";
import {isSolo} from "../session";
import {TanksGameFlowSystem} from "./gameFlowSystem";
import {HeldTicks} from "./heldTicks";
import {RoundSystem} from "../roundSystem";
import {ShellHitSystem} from "../shellHitSystem";
import {PickupSystem} from "../powerUps/pickupSystem";
import {SurvivalWaveSystem} from "../survival/survivalWaveSystem";
import {HitStop} from "../fx/hitStop";

const NO_TICK = 0;
const ONE_TICK = 1;
const TANK_ROWS = {write: {tank: Tank}};
const SHELL_ROWS = {write: {shell: Shell}};
const PICKUP_ROWS = {write: {pickup: Pickup}};
const BOT_ROWS = {write: {bot: TankBot}};

const FreezeLevel = {
    None: 0,
    Gameplay: 1,
    Everything: 2,
} as const;

type FreezeLevel = typeof FreezeLevel[keyof typeof FreezeLevel];

function heldSystemsOf(): Readonly<Record<FreezeLevel, readonly SystemCtor<System>[]>> {
    const gameplay = [PredictedSimulationGroup, TankBotSystem, PlayerTankSystem, SurvivalWaveSystem, RoundSystem, ShellHitSystem, PickupSystem];
    const motion = [MotionSystem, LifetimeSystem, TweenSpriteTintSystem, TweenSpriteOpacitySystem, PhysicsSystemGroup];
    return {[FreezeLevel.None]: [], [FreezeLevel.Gameplay]: gameplay, [FreezeLevel.Everything]: [...gameplay, ...motion]};
}

function shifted(tick: number, ticks: number): number {
    return tick > NO_TICK ? tick + ticks : tick;
}

function freezeLevelOf(state: TanksState): FreezeLevel {
    if (state.paused) return FreezeLevel.Everything;
    return state.phase === TanksPhase.StageClear || state.phase === TanksPhase.GameOver || state.phase === TanksPhase.Victory ? FreezeLevel.Gameplay : FreezeLevel.None;
}

export class SimulationFreezeSystem extends System {
    private _tanks = this.createEntityQuery([Tank]);
    private _shells = this.createEntityQuery([Shell]);
    private _pickups = this.createEntityQuery([Pickup]);
    private _bots = this.createEntityQuery([TankBot]);
    private readonly _held = new HeldSystems();
    private readonly _heldAt = heldSystemsOf();
    private _level: FreezeLevel = FreezeLevel.None;
    private _frozenAtTick = NO_TICK;
    private _shiftTicks = NO_TICK;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TanksGameFlowSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [PlayerTankSystem, TankBotSystem, PredictedSimulationGroup, MotionSystem, LifetimeSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksState);
    }

    onUpdate(): void {
        const solo = isSolo(this.world), hitStop = this.world.resources.getOrCreate(HitStop);
        if (!solo) hitStop.cancel();
        const level = hitStop.advanceFrame() ? FreezeLevel.Everything : solo ? freezeLevelOf(this.world.resources.get(TanksState)) : FreezeLevel.None;
        const wasEverything = this._level === FreezeLevel.Everything, tick = this.world.time.tickCount;
        if (level !== FreezeLevel.None) this.world.resources.getOrCreate(HeldTicks).hold(ONE_TICK);
        if (level === this._level) return;
        if (level === FreezeLevel.Everything) this._frozenAtTick = tick;
        else if (wasEverything) this.shiftDeadlines(tick - this._frozenAtTick);
        this._level = level;
        this._held.holdOnly(this.world, this._heldAt[level]);
    }

    private shiftDeadlines(ticks: number): void {
        this._shiftTicks = ticks;
        this._tanks.stream(TANK_ROWS).consume(({tank}) => {
            tank.nextFireTick = shifted(tank.nextFireTick, this._shiftTicks);
            tank.respawnTick = shifted(tank.respawnTick, this._shiftTicks);
            tank.protectedUntilTick = shifted(tank.protectedUntilTick, this._shiftTicks);
            tank.powerUpUntilTick = shifted(tank.powerUpUntilTick, this._shiftTicks);
        });
        this._shells.stream(SHELL_ROWS).consume(({shell}) => {
            shell.expiryTick = shifted(shell.expiryTick, this._shiftTicks);
        });
        this._pickups.stream(PICKUP_ROWS).consume(({pickup}) => {
            pickup.expiryTick = shifted(pickup.expiryTick, this._shiftTicks);
        });
        this._bots.stream(BOT_ROWS).consume(({bot}) => {
            bot.nextLookTick = shifted(bot.nextLookTick, this._shiftTicks);
            bot.wanderUntilTick = shifted(bot.wanderUntilTick, this._shiftTicks);
            bot.alignedSinceTick = shifted(bot.alignedSinceTick, this._shiftTicks);
            bot.nextShotTick = shifted(bot.nextShotTick, this._shiftTicks);
        });
    }
}
