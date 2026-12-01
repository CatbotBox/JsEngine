import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {SystemGroup} from "../core/systemGroup";
import {ClientPrediction} from "./clientPrediction";
import {NetworkClient, NetworkClientState} from "./networkClient";
import {PREDICTED_SIMULATION_PRIORITY} from "./networkPriorities";
import {PredictionTick} from "./predictionTick";

const NOT_RESIMULATING = false;
const BLOCKS_PRESENTATION = true;

export class PredictedSimulationGroup extends SystemGroup {
    private prediction: ClientPrediction | undefined;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override priority(): number {
        return PREDICTED_SIMULATION_PRIORITY;
    }

    protected override blocksPresentation(): boolean {
        return BLOCKS_PRESENTATION;
    }

    public override onUpdate(): void {
        const client = this.world.resources.tryGet(NetworkClient);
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
