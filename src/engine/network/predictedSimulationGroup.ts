import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {SystemGroup} from "../core/systemGroup";
import {ClientPrediction} from "./clientPrediction";
import {NetworkClient, NetworkClientState} from "./networkClient";
import {PredictionTick} from "./predictionTick";
import {LifetimeSystem} from "../motion/lifetimeSystem";
import {MotionSystem} from "../motion/motionSystem";
import type {System, SystemCtor} from "../core/system";

const NOT_RESIMULATING = false;
const BLOCKS_PRESENTATION = true;
const RESIMULATES_TICKS = true;

export class PredictedSimulationGroup extends SystemGroup {
    private prediction: ClientPrediction | undefined;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [MotionSystem, LifetimeSystem];
    }

    protected override blocksPresentation(): boolean {
        return BLOCKS_PRESENTATION;
    }

    public override resimulatesTicks(): boolean {
        return RESIMULATES_TICKS;
    }

    public override onUpdate(): void {
        const client = this.world.resources.tryGet(NetworkClient);
        if (client?.state === NetworkClientState.Reconnecting) return;
        if (client === undefined || client.state !== NetworkClientState.Connected) {
            this.simulateTick(this.world.time.tickCount, NOT_RESIMULATING);
            return;
        }
        this.prediction ??= new ClientPrediction(this);
        this.prediction.update(client);
    }

    public simulateTick(tick: number, isResimulating: boolean): void {
        this.world.resources.getOrCreate(PredictionTick).startStep(tick, isResimulating);
        super.onUpdate();
    }
}
