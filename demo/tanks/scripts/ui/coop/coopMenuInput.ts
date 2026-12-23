import {canHostCoop, hostCoop, joinCoop, leaveCoop} from "@jsengine/engine/coop";
import type {CoopSession} from "@jsengine/engine/coop";
import type {World} from "@jsengine/engine/core";
import type {Input} from "@jsengine/engine/input";
import {cueMenu, MenuCue} from "@jsengine/engine/ui/gameMenu";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {TanksConfig} from "../../../generated/config";
import {ModeChoice} from "../../online/onlineComponents";
import {hostsSurvival, teamRequestsOf} from "../../online/teamRequests";
import type {HostedMode} from "../../online/teamRequests";
import {TanksCoopAction, TanksCoopView} from "./coopComponents";
import type {CoopMenuParts} from "./coopMenuParts";
import type {CoopAddressInput} from "./coopAddressInput";
import {editsText, hoveredButtonOf, PointerMoves, pressesDisabledButton, tabMovedFocus, takesFocus} from "./coopPointer";
import {clickedCoopAction, submitted} from "./coopMenuEvents";

const CLOSES_MENU = true;
const KEEPS_MENU = false;

export class CoopMenuInput {
    private readonly _pointerMoves = new PointerMoves();
    private _pointerMoved = false;

    public constructor(
        private readonly world: World,
        private readonly parts: CoopMenuParts,
        private readonly address: CoopAddressInput,
        private readonly actions: ProjectInputActions,
    ) {
    }

    public closes(view: TanksCoopView, session: CoopSession, input: Input): boolean {
        const clicked = clickedCoopAction(this.world), back = input.actionPressed(this.actions.menuBack);
        this._pointerMoved = this._pointerMoves.follow(input);
        if (view === TanksCoopView.Notice) return this.dismissesNotice(clicked, back, input, session);
        if (view === TanksCoopView.Busy) return this.cancels(clicked, back, input);
        return this.followsJoin(clicked, back, input);
    }

    private dismissesNotice(clicked: TanksCoopAction | undefined, back: boolean, input: Input, session: CoopSession): boolean {
        if (clicked !== TanksCoopAction.Ok && !back && !input.actionPressed(this.actions.menuConfirm)) return this.keepsMenu(input);
        cueMenu(this.world, back ? MenuCue.Back : MenuCue.Confirm);
        session.notice = undefined;
        return CLOSES_MENU;
    }

    private cancels(clicked: TanksCoopAction | undefined, back: boolean, input: Input): boolean {
        if (clicked !== TanksCoopAction.Cancel && !back) return this.keepsMenu(input);
        cueMenu(this.world, MenuCue.Back);
        leaveCoop(this.world);
        return KEEPS_MENU;
    }

    private followsJoin(clicked: TanksCoopAction | undefined, back: boolean, input: Input): boolean {
        const actions = this.actions, menu = this.world.resources.get(TanksConfig).coop.menu;
        if (clicked === TanksCoopAction.Join || submitted(this.world, this.parts.address) || input.actionPressed(actions.menuConfirm)) {
            const target = this.address.submit(this.world, this.parts);
            cueMenu(this.world, target === undefined ? MenuCue.Denied : MenuCue.Confirm);
            if (target !== undefined) joinCoop(this.world, target);
            return KEEPS_MENU;
        }
        if (clicked === TanksCoopAction.HostCoop || input.actionPressed(actions.hostCoop)) return this.hosts(hostsSurvival(this.world) ? ModeChoice.Survival : ModeChoice.Coop);
        if (clicked === TanksCoopAction.HostVersus || input.actionPressed(actions.hostVersus)) return this.hosts(ModeChoice.Versus);
        if (clicked === TanksCoopAction.Back || back) {
            cueMenu(this.world, MenuCue.Back);
            return CLOSES_MENU;
        }
        if (!this.address.padChanges(this.world, this.parts, input, actions, menu.padCharacters)) return this.keepsMenu(input);
        cueMenu(this.world, MenuCue.Move);
        return KEEPS_MENU;
    }

    private hosts(mode: HostedMode): boolean {
        cueMenu(this.world, canHostCoop(this.world) ? MenuCue.Confirm : MenuCue.Denied);
        teamRequestsOf(this.world).hostMode = mode;
        hostCoop(this.world);
        return KEEPS_MENU;
    }

    private hoverMovedFocus(): boolean {
        return this._pointerMoved && !editsText(this.world) && takesFocus(this.world, hoveredButtonOf(this.world, this.parts.buttons.values()));
    }

    private keepsMenu(input: Input): boolean {
        if (pressesDisabledButton(this.world, input, this.parts.buttons.values())) cueMenu(this.world, MenuCue.Denied);
        else if (tabMovedFocus(this.world, input) || this.hoverMovedFocus()) cueMenu(this.world, MenuCue.Move);
        return KEEPS_MENU;
    }
}
