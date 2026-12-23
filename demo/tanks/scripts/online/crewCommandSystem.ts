import {isHostingCoop} from "@jsengine/engine/coop";
import {BeforeTranslationSystemGroup, INCLUDING_DISABLED, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import {GhostOwner, localGhostOwnerOf, NetworkClient, NO_GHOST_OWNER} from "@jsengine/engine/network";
import {TanksRunOptions} from "../../generated/config";
import {isConnectedClient} from "../session";
import {ModeChoice, NO_DIFFICULTY_CHOICE, TanksCrew} from "./onlineComponents";
import {NO_RETRY_PRESSES, teamRequestsOf} from "./teamRequests";

const COMMAND_ROWS = {read: {owner: GhostOwner}, write: {crew: TanksCrew}};

export class CrewCommandSystem extends System {
    private _crews = this.createEntityQuery([TanksCrew, GhostOwner]);
    private _localOwner = NO_GHOST_OWNER;
    private _modeChoice: number = ModeChoice.Any;
    private _difficulty = NO_DIFFICULTY_CHOICE;
    private _retryPresses = NO_RETRY_PRESSES;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
    }

    onUpdate(): void {
        const requests = teamRequestsOf(this.world);
        if (!isConnectedClient(this.world)) {
            requests.retryPresses = NO_RETRY_PRESSES;
            return;
        }
        this._localOwner = localGhostOwnerOf(this.world);
        this._modeChoice = isHostingCoop(this.world) ? requests.hostMode : ModeChoice.Any;
        this._difficulty = this.world.resources.tryGet(TanksRunOptions)?.difficulty ?? NO_DIFFICULTY_CHOICE;
        this._retryPresses = requests.retryPresses;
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
