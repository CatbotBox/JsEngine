import {Resource} from "@jsengine/engine/core";
import type {NetworkServerConnection} from "@jsengine/engine/network";
import {SAVED_COUNT, SAVED_NUMBER, savedRecord} from "@jsengine/engine/saveData";
import {savedCollection, savedWorldFormat} from "@jsengine/engine/savedWorlds";

export const SAVED_DIGGERS = savedCollection("diggers", savedRecord({
    place: savedRecord({x: SAVED_NUMBER, y: SAVED_NUMBER}),
    look: savedRecord({firstName: SAVED_COUNT, secondName: SAVED_COUNT, suit: SAVED_COUNT}),
}));

export const UNDERWORKS_WORLD = savedWorldFormat({game: "underworks", collections: [SAVED_DIGGERS]});

export class DiggerKeys extends Resource {
    public keyOf(_connection: NetworkServerConnection): string | undefined {
        return undefined;
    }
}
