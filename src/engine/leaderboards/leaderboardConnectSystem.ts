import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {NetworkRoles} from "../core/networkRoles";
import {System} from "../core/system";
import {leaderboardsOf} from "./leaderboards";
import {LeaderboardSettings} from "./leaderboardSettings";

export class LeaderboardConnectSystem extends System {
    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(LeaderboardSettings);
    }

    onUpdate(): void {
        if (this.world.platform.site !== undefined) leaderboardsOf(this.world).connect();
        this.enabled = false;
    }
}
