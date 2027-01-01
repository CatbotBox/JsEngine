import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {NetworkServer} from "@jsengine/engine/network";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {SwarmAugment} from "./augmentComponents";
import {SwarmConfig, SwarmState} from "../../generated/resources";
import {SWARM_CONFIG_FILE} from "../session";
import {ScoreboardSystem} from "../flow/scoreboardSystem";
import {picksOf} from "./augmentPicks";

const NO_AUGMENT_GHOSTS = 0;
const AUGMENT_PREFAB_FIELD = "SwarmConfig.coop.augment";
const BOARD_WRITE_ROWS = {write: {board: SwarmAugment}};

export class AugmentBoardSystem extends System {
    private _boards = this.createEntityQuery([SwarmAugment]);
    private _state!: SwarmState;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ScoreboardSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        if (this._boards.entityCountIncludingDisabled() === NO_AUGMENT_GHOSTS) {
            this.spawnBoards();
            return;
        }
        this._state = this.world.resources.get(SwarmState);
        this._boards.stream(BOARD_WRITE_ROWS).consume(({board}) => {
            const picks = picksOf(this._state.augmentPicks, board.augment);
            const offeredAs = this._state.augmentChoices.indexOf(board.augment);
            if (board.picks === picks && board.offeredAs === offeredAs) return Unchanged;
            board.picks = picks;
            board.offeredAs = offeredAs;
            return undefined;
        });
    }

    private spawnBoards(): void {
        const config = this.world.resources.get(SwarmConfig);
        const prefab = requirePrefab(config.coop.augment, AUGMENT_PREFAB_FIELD, SWARM_CONFIG_FILE);
        const spawner = this.world.resources.get(PrefabSpawner), buffer = commandBufferOf(this.world);
        for (let augment = 0; augment < config.augments.list.length; augment++) {
            spawner.spawn(buffer, prefab).rootComponent(SwarmAugment).augment = augment;
        }
    }
}
