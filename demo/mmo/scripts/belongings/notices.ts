import type {World} from "@jsengine/engine/core";
import type {ItemRefusal} from "@jsengine/engine/items";
import {gameMessage, NetworkServer} from "@jsengine/engine/network";
import {SAVED_TEXT, savedRecord} from "@jsengine/engine/saveData";
import {UiToast} from "@jsengine/engine/ui/notice";
import {isServing} from "../session";

const NOTICE_MESSAGE_NUMBER = 2;
const NOTICES_PER_SECOND = 4;

export const NOTICE = gameMessage({number: NOTICE_MESSAGE_NUMBER, name: "notice", shape: savedRecord({text: SAVED_TEXT}), perSecond: NOTICES_PER_SECOND});

export function tellPlayer(world: World, connectionId: number, text: string): void {
    if (!isServing(world)) {
        UiToast.show(world, text);
        return;
    }
    const server = world.resources.get(NetworkServer), connection = server.connectionWithId(connectionId);
    if (connection !== undefined) server.send(connection, NOTICE, {text});
}

export function tellRefusal(world: World, connectionId: number, refusal: ItemRefusal | undefined): boolean {
    if (refusal !== undefined) tellPlayer(world, connectionId, refusal.text);
    return refusal !== undefined;
}
