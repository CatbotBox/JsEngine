import type {World} from "../../core/world";
import {UiHost} from "../../ui/node/uiHost";
import {inviteLinkOf} from "./quickPlay";

export function copyInviteLink(world: World): boolean {
    const link = inviteLinkOf(world), clipboard = world.resources.tryGet(UiHost)?.clipboard;
    if (link === undefined || clipboard?.writeText === undefined) return false;
    clipboard.writeText(link);
    return true;
}
