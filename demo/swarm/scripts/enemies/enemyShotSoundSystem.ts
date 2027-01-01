import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import {NetworkClient} from "@jsengine/engine/network";
import {EnemyShot} from "./enemyComponents";
import {SwarmConfig} from "../../generated/resources";
import {isConnectedClient} from "../session";
import {playEnemyShotSounds} from "../audio/sounds";

const NO_SHOTS = 0;
const SHOT_ROWS = {write: {shot: EnemyShot}};

export class EnemyShotSoundSystem extends System {
    private _shots = this.createEntityQuery([EnemyShot]);
    private _heard = NO_SHOTS;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._shots);
    }

    onUpdate(): void {
        if (!isConnectedClient(this.world)) return;
        this._heard = NO_SHOTS;
        this._shots.stream(SHOT_ROWS).consume(({shot}) => {
            if (shot.heard) return Unchanged;
            shot.heard = true;
            this._heard++;
            return undefined;
        });
        playEnemyShotSounds(this.world, this._heard);
    }
}
