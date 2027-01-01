import {commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import {copyFields, NetworkServer} from "@jsengine/engine/network";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {SCOREBOARD_FIELDS, SwarmScoreboard} from "./flowComponents";
import {SwarmConfig, SwarmState} from "../../generated/resources";
import {SWARM_CONFIG_FILE} from "../session";
import {SwarmHudSystem} from "../ui/hud/hud";
import type {SystemCtor} from "@jsengine/engine/core";

const SCOREBOARD_PREFAB_FIELD = "SwarmConfig.coop.scoreboard";
const NO_SCOREBOARDS = 0;
const SCOREBOARD_ROWS = {write: {scoreboard: SwarmScoreboard}};

function wholeSecondsMsOf(ms: number): number {
    return Math.floor(ms / MS_PER_SECOND) * MS_PER_SECOND;
}

export class ScoreboardSystem extends System {
    private _scoreboards = this.createEntityQuery([SwarmScoreboard]);
    private _state!: SwarmState;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmHudSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        if (this._scoreboards.entityCountIncludingDisabled() === NO_SCOREBOARDS) {
            const prefab = requirePrefab(this.world.resources.get(SwarmConfig).coop.scoreboard, SCOREBOARD_PREFAB_FIELD, SWARM_CONFIG_FILE);
            this.world.resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), prefab);
            return;
        }
        this._state = this.world.resources.get(SwarmState);
        this._scoreboards.stream(SCOREBOARD_ROWS).consume(({scoreboard}) => {
            const runTimeMs = wholeSecondsMsOf(this._state.runTimeMs), timePassed = scoreboard.runTimeMs !== runTimeMs;
            scoreboard.runTimeMs = runTimeMs;
            return copyFields(this._state, scoreboard, SCOREBOARD_FIELDS) || timePassed ? undefined : Unchanged;
        });
    }
}
