import {commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {NetworkServer} from "@jsengine/engine/network";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {TanksConfig, TanksState} from "../../generated/config";
import {isServerHost, TANKS_CONFIG_FILE} from "../session";
import {RoundSystem} from "../roundSystem";
import {TanksScoreboard} from "./onlineComponents";

const SCOREBOARD_PREFAB_FIELD = "TanksConfig.online.scoreboardPrefab";
const NO_SCOREBOARDS = 0;
const SCOREBOARD_ROWS = {write: {scoreboard: TanksScoreboard}};

function showsState(scoreboard: Readonly<TanksScoreboard>, state: Readonly<TanksState>): boolean {
    return scoreboard.mode === state.mode && scoreboard.phase === state.phase && scoreboard.stage === state.stage && scoreboard.difficulty === state.difficulty
        && scoreboard.score === state.score && scoreboard.kills === state.kills && scoreboard.stageKills === state.stageKills && scoreboard.teamSize === state.teamSize
        && scoreboard.clearPoints === state.clearPoints && scoreboard.quickPoints === state.quickPoints && scoreboard.survival === state.survival && scoreboard.wave === state.wave
        && scoreboard.lives === state.lives && scoreboard.waveBots === state.waveBots && scoreboard.gainedLives === state.gainedLives;
}

export class ScoreboardSystem extends System {
    private _scoreboards = this.createEntityQuery([TanksScoreboard]);
    private _state!: TanksState;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [RoundSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
        this.requireResourceForUpdate(TanksState);
        this.requireResourceForUpdate(TanksConfig);
    }

    onUpdate(): void {
        if (!isServerHost(this.world)) return;
        if (this._scoreboards.entityCountIncludingDisabled() === NO_SCOREBOARDS) {
            const prefab = requirePrefab(this.world.resources.get(TanksConfig).online.scoreboardPrefab, SCOREBOARD_PREFAB_FIELD, TANKS_CONFIG_FILE);
            this.world.resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), prefab);
            return;
        }
        this._state = this.world.resources.get(TanksState);
        this._scoreboards.stream(SCOREBOARD_ROWS).consume(({scoreboard}) => {
            const state = this._state;
            if (showsState(scoreboard, state)) return Unchanged;
            scoreboard.mode = state.mode;
            scoreboard.phase = state.phase;
            scoreboard.stage = state.stage;
            scoreboard.difficulty = state.difficulty;
            scoreboard.score = state.score;
            scoreboard.kills = state.kills;
            scoreboard.stageKills = state.stageKills;
            scoreboard.teamSize = state.teamSize;
            scoreboard.clearPoints = state.clearPoints;
            scoreboard.quickPoints = state.quickPoints;
            scoreboard.survival = state.survival;
            scoreboard.wave = state.wave;
            scoreboard.lives = state.lives;
            scoreboard.waveBots = state.waveBots;
            scoreboard.gainedLives = state.gainedLives;
            return undefined;
        });
    }
}
