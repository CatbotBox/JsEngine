import {ITEM_COLLECTIONS} from "@jsengine/engine/items";
import {PLAYER_KEYS} from "@jsengine/engine/players";
import {SAVED_COUNT, SAVED_NUMBER, savedOr, savedRecord} from "@jsengine/engine/saveData";
import {savedCollection, savedWorldFormat} from "@jsengine/engine/savedWorlds";
import {TILE_COLLECTIONS} from "@jsengine/engine/tileMaps/saving";
import {SAVED_PIPE_WORKS} from "./savedPipeWorks";

const BEFORE_MAPS_WERE_SAVED = 0;

export const SAVED_DIGGERS = savedCollection("diggers", savedRecord({
    place: savedRecord({x: SAVED_NUMBER, y: SAVED_NUMBER}),
    mapEdition: savedOr(SAVED_COUNT, () => BEFORE_MAPS_WERE_SAVED),
    look: savedRecord({firstName: SAVED_COUNT, secondName: SAVED_COUNT, suit: SAVED_COUNT}),
}));

export const MMO_WORLD = savedWorldFormat({game: "mmo", collections: [SAVED_DIGGERS, SAVED_PIPE_WORKS, ...ITEM_COLLECTIONS, PLAYER_KEYS, ...TILE_COLLECTIONS]});
