import {NetworkRoles, System} from "@jsengine/engine/core";
import {keepPlayerKeys, PLAYER_KEYS} from "@jsengine/engine/players";
import {openSavedWorld, SavedWorld, savedWorldFormat} from "@jsengine/engine/savedWorlds";

const WORLD = savedWorldFormat({game: "players-fixture", collections: [PLAYER_KEYS]});

export class KeptPlayersSystem extends System {
    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override onCreate(): void {
        openSavedWorld(this.world, WORLD);
        this.requireResourceForUpdate(SavedWorld);
    }

    public onUpdate(): void {
        keepPlayerKeys(this.world, this.world.resources.get(SavedWorld));
    }
}
