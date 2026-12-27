import {BeforeTranslationSystemGroup} from "../../core/beforeTranslationSystemGroup";
import {NetworkRoles} from "../../core/networkRoles";
import {System} from "../../core/system";
import type {SystemCtor} from "../../core/system";
import {NetworkClient} from "../../network/networkClient";
import {MatchRequests} from "./matchRequests";
import {QuickPlayOffer} from "./quickPlayOffer";

export class QuickPlayOfferSystem extends System {
    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
    }

    onUpdate(): void {
        const {site} = this.world.platform, requests = MatchRequests.of(site);
        if (requests !== undefined) this.world.resources.insert(new QuickPlayOffer(requests, site?.openedMatchOrNone));
        this.enabled = false;
    }
}

export const QUICK_PLAY_SYSTEMS: readonly SystemCtor<System>[] = [QuickPlayOfferSystem];
