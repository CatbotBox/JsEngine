import {PLAYER_KEYS} from "@jsengine/engine/players";
import {SAVED_COUNT, SAVED_NUMBER, savedRecord} from "@jsengine/engine/saveData";
import {savedCollection, savedWorldFormat} from "@jsengine/engine/savedWorlds";

export const SAVED_DIGGERS = savedCollection("diggers", savedRecord({
    place: savedRecord({x: SAVED_NUMBER, y: SAVED_NUMBER}),
    look: savedRecord({firstName: SAVED_COUNT, secondName: SAVED_COUNT, suit: SAVED_COUNT}),
}));

export const UNDERWORKS_WORLD = savedWorldFormat({game: "underworks", collections: [SAVED_DIGGERS, PLAYER_KEYS]});
