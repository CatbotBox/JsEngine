import {canHostCoop, hostCoop, joinCoop, leaveCoop} from "@jsengine/engine/coop";
import type {CoopSession} from "@jsengine/engine/coop";
import type {World} from "@jsengine/engine/core";
import type {Input} from "@jsengine/engine/input";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {TanksConfig} from "../../../generated/config";
import {ModeChoice} from "../../online/onlineComponents";
import {hostsSurvival, teamRequestsOf} from "../../online/teamRequests";
import type {HostedMode} from "../../online/teamRequests";
import {TanksCoopAction, TanksCoopView} from "./coopComponents";
import type {CoopMenuParts} from "./coopMenuParts";
import type {CoopAddressInput} from "./coopAddressInput";
import {editsText, hoveredButtonOf, PointerMoves, pressesDisabledButton, tabMovedFocus, takesFocus} from "../menu/menuInput";
import {MenuSound, playMenuSound} from "../menu/menuSounds";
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
        playMenuSound(this.world, back ? MenuSound.Back : MenuSound.Confirm);
        session.notice = undefined;
        return CLOSES_MENU;
    }

    private cancels(clicked: TanksCoopAction | undefined, back: boolean, input: Input): boolean {
        if (clicked !== TanksCoopAction.Cancel && !back) return this.keepsMenu(input);
        playMenuSound(this.world, MenuSound.Back);
        leaveCoop(this.world);
        return KEEPS_MENU;
    }

    private followsJoin(clicked: TanksCoopAction | undefined, back: boolean, input: Input): boolean {
        const actions = this.actions, menu = this.world.resources.get(TanksConfig).coop.menu;
        if (clicked === TanksCoopAction.Join || submitted(this.world, this.parts.address) || input.actionPressed(actions.menuConfirm)) {
            const target = this.address.submit(this.world, this.parts);
            playMenuSound(this.world, target === undefined ? MenuSound.Denied : MenuSound.Confirm);
            if (target !== undefined) joinCoop(this.world, target);
            return KEEPS_MENU;
        }
        if (clicked === TanksCoopAction.HostCoop || input.actionPressed(actions.hostCoop)) return this.hosts(hostsSurvival(this.world) ? ModeChoice.Survival : ModeChoice.Coop);
        if (clicked === TanksCoopAction.HostVersus || input.actionPressed(actions.hostVersus)) return this.hosts(ModeChoice.Versus);
        if (clicked === TanksCoopAction.Back || back) {
            playMenuSound(this.world, MenuSound.Back);
            return CLOSES_MENU;
        }
        if (!this.address.padChanges(this.world, this.parts, input, actions, menu.padCharacters)) return this.keepsMenu(input);
        playMenuSound(this.world, MenuSound.Move);
        return KEEPS_MENU;
    }

    private hosts(mode: HostedMode): boolean {
        playMenuSound(this.world, canHostCoop(this.world) ? MenuSound.Confirm : MenuSound.Denied);
        teamRequestsOf(this.world).hostMode = mode;
        hostCoop(this.world);
        return KEEPS_MENU;
    }

    private hoverMovedFocus(): boolean {
        return this._pointerMoved && !editsText(this.world) && takesFocus(this.world, hoveredButtonOf(this.world, this.parts.buttons.values()));
    }

    private keepsMenu(input: Input): boolean {
        if (pressesDisabledButton(this.world, input, this.parts.buttons.values())) playMenuSound(this.world, MenuSound.Denied);
        else if (tabMovedFocus(this.world, input) || this.hoverMovedFocus()) playMenuSound(this.world, MenuSound.Move);
        return KEEPS_MENU;
    }
}
