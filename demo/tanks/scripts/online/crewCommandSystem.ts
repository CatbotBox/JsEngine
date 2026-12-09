import {BeforeTranslationSystemGroup, INCLUDING_DISABLED, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import {GhostOwner, localGhostOwnerOf, NetworkClient, NO_GHOST_OWNER} from "@jsengine/engine/network";
import {TanksRunOptions} from "../../generated/config";
import {isConnectedClient} from "../session";
import {coopSessionOf, isHosting} from "../ui/coop/coopSession";
import {ModeChoice, NO_DIFFICULTY_CHOICE, TanksCrew} from "./onlineComponents";

const COMMAND_ROWS = {read: {owner: GhostOwner}, write: {crew: TanksCrew}};

export class CrewCommandSystem extends System {
    private _crews = this.createEntityQuery([TanksCrew, GhostOwner]);
    private _localOwner = NO_GHOST_OWNER;
    private _modeChoice: number = ModeChoice.Any;
    private _difficulty = NO_DIFFICULTY_CHOICE;
    private _retryPresses = 0;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
        this.requireAnyForUpdate(this._crews);
    }

    onUpdate(): void {
        if (!isConnectedClient(this.world)) return;
        const session = coopSessionOf(this.world);
        this._localOwner = localGhostOwnerOf(this.world);
        this._modeChoice = isHosting(this.world) ? session.hostMode : ModeChoice.Any;
        this._difficulty = this.world.resources.tryGet(TanksRunOptions)?.difficulty ?? NO_DIFFICULTY_CHOICE;
        this._retryPresses = session.retryPresses;
        this._crews.stream(COMMAND_ROWS, INCLUDING_DISABLED).consume(({owner, crew}) => {
            if (owner.connectionId !== this._localOwner) return Unchanged;
            if (crew.modeChoice === this._modeChoice && crew.difficulty === this._difficulty && crew.retryPresses === this._retryPresses) return Unchanged;
            crew.modeChoice = this._modeChoice;
            crew.difficulty = this._difficulty;
            crew.retryPresses = this._retryPresses;
            return undefined;
        });
    }
}
