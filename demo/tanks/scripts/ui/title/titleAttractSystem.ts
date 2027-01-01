import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {TanksConfig, TanksPhase} from "../../../generated/resources";
import {Tank} from "../../components";
import {botWakeTickOf, spawnBotTank} from "../../bots/botSpawns";
import {TankBotSystem} from "../../bots/tankBotSystem";
import {activeScenePathOf, soloPhaseOf, TITLE_SCENE_FILE} from "../../flow/runPhases";
import {TanksGameFlowSystem} from "../../flow/gameFlowSystem";
import {noiseKeyOf} from "../../seededNoise";

const FIRST_ATTRACT_OWNER = -2;
const ATTRACT_NOISE_GROUP = -1;
const NO_TANKS = 0;

export class TitleAttractSystem extends System {
    private _tanks = this.createEntityQuery([Tank]);

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TanksGameFlowSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TankBotSystem, PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
    }

    onUpdate(): void {
        if (soloPhaseOf(this.world) !== TanksPhase.Title || activeScenePathOf(this.world) !== TITLE_SCENE_FILE) return;
        if (this._tanks.entityCountIncludingDisabled() > NO_TANKS) return;
        const buffer = commandBufferOf(this.world), wakeTick = botWakeTickOf(this.world);
        this.world.resources.get(TanksConfig).attract.bots.forEach((point, index) => {
            const owner = FIRST_ATTRACT_OWNER - index;
            spawnBotTank(this.world, buffer, point, owner, owner, wakeTick, noiseKeyOf(ATTRACT_NOISE_GROUP, index));
        });
    }
}
