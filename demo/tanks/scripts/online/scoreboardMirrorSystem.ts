import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {copyFields, NetworkClient} from "@jsengine/engine/network";
import {TanksState} from "../../generated/resources";
import {isConnectedClient} from "../session";
import {HudSystem} from "../hud/hudSystem";
import {TanksProgressSystem} from "../progress/progressSystem";
import {TanksResultsMenuSystem} from "../ui/results/resultsMenuSystem";
import {SCOREBOARD_FIELDS, TanksScoreboard} from "./onlineComponents";

const NO_TIME = 0;

export class ScoreboardMirrorSystem extends System {
    private _scoreboards = this.createEntityQuery([TanksScoreboard]);

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [HudSystem, TanksProgressSystem, TanksResultsMenuSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
        this.requireResourceForUpdate(TanksState);
        this.requireAnyForUpdate(this._scoreboards);
    }

    onUpdate(): void {
        if (!isConnectedClient(this.world)) return;
        const scoreboard = this._scoreboards.tryGetSingleton({scoreboard: TanksScoreboard})?.scoreboard;
        if (scoreboard === undefined) return;
        const state = this.world.resources.get(TanksState);
        const phaseChanged = scoreboard.phase !== state.phase || scoreboard.stage !== state.stage || scoreboard.wave !== state.wave;
        copyFields(scoreboard, state, SCOREBOARD_FIELDS);
        state.phaseTimeMs = phaseChanged ? NO_TIME : state.phaseTimeMs + this.world.time.deltaTimeMs;
    }
}
