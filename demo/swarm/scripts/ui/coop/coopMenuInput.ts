import type {World} from "@jsengine/engine/core";
import type {Input} from "@jsengine/engine/input";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {SwarmConfig} from "../../../generated/config";
import {playUiConfirmSound} from "../../audio/cueSounds";
import {SwarmCoopAction, SwarmCoopView} from "./coopComponents";
import {hostCoop, joinCoop, leaveCoop} from "./coopSession";
import type {SwarmCoopSession} from "./coopSession";
import type {CoopMenuParts} from "./coopMenuParts";
import type {CoopAddressInput} from "./coopAddressInput";
import {clickedCoopAction, submitted} from "./coopMenuEvents";

const CLOSES_MENU = true;
const KEEPS_MENU = false;

export class CoopMenuInput {
    public constructor(
        private readonly world: World,
        private readonly parts: CoopMenuParts,
        private readonly address: CoopAddressInput,
        private readonly actions: ProjectInputActions,
    ) {
    }

    public closes(view: SwarmCoopView, session: SwarmCoopSession, input: Input): boolean {
        const clicked = clickedCoopAction(this.world), back = input.actionPressed(this.actions.closeSettings);
        if (view === SwarmCoopView.Notice) return this.dismissesNotice(clicked, back, input, session);
        if (view === SwarmCoopView.Busy) return this.cancels(clicked, back);
        return this.followsJoin(clicked, back, input);
    }

    private dismissesNotice(clicked: SwarmCoopAction | undefined, back: boolean, input: Input, session: SwarmCoopSession): boolean {
        if (clicked !== SwarmCoopAction.Ok && !back && !input.actionPressed(this.actions.menuConfirm)) return KEEPS_MENU;
        session.notice = undefined;
        playUiConfirmSound(this.world);
        return CLOSES_MENU;
    }

    private cancels(clicked: SwarmCoopAction | undefined, back: boolean): boolean {
        if (clicked !== SwarmCoopAction.Cancel && !back) return KEEPS_MENU;
        leaveCoop(this.world);
        playUiConfirmSound(this.world);
        return KEEPS_MENU;
    }

    private followsJoin(clicked: SwarmCoopAction | undefined, back: boolean, input: Input): boolean {
        const actions = this.actions, menu = this.world.resources.get(SwarmConfig).coop.menu;
        if (clicked === SwarmCoopAction.Join || submitted(this.world, this.parts.address) || input.actionPressed(actions.menuConfirm)) {
            const target = this.address.submit(this.world, this.parts, menu);
            if (target !== undefined) joinCoop(this.world, target);
            playUiConfirmSound(this.world);
            return KEEPS_MENU;
        }
        if (clicked === SwarmCoopAction.Host || input.actionPressed(actions.hostCoop)) {
            hostCoop(this.world);
            playUiConfirmSound(this.world);
            return KEEPS_MENU;
        }
        if (clicked === SwarmCoopAction.Back || back) {
            playUiConfirmSound(this.world);
            return CLOSES_MENU;
        }
        this.address.applyPad(this.world, this.parts, input, actions, menu.padCharacters);
        return KEEPS_MENU;
    }
}
