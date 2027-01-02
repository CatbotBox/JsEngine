import {PLAYER_KEYS} from "@jsengine/engine/players";
import {SAVED_COUNT, SAVED_NUMBER, SAVED_TEXT, savedOr, savedRecord} from "@jsengine/engine/saveData";
import {savedCollection, savedWorldFormat} from "@jsengine/engine/savedWorlds";
import {TILE_COLLECTIONS} from "@jsengine/engine/tileMaps/saving";
import {SAVED_PIPE_WORKS} from "./savedPipeWorks";

const BEFORE_MAPS_WERE_SAVED = 0;
const NEVER_WORKED = {job: "", scrap: 0, pipePieces: 0};

export const SAVED_DIGGERS = savedCollection("diggers", savedRecord({
    place: savedRecord({x: SAVED_NUMBER, y: SAVED_NUMBER}),
    mapEdition: savedOr(SAVED_COUNT, () => BEFORE_MAPS_WERE_SAVED),
    look: savedRecord({firstName: SAVED_COUNT, secondName: SAVED_COUNT, suit: SAVED_COUNT}),
    work: savedOr(savedRecord({job: SAVED_TEXT, scrap: SAVED_COUNT, pipePieces: SAVED_COUNT}), () => NEVER_WORKED),
}));

export const UNDERWORKS_WORLD = savedWorldFormat({game: "underworks", collections: [SAVED_DIGGERS, SAVED_PIPE_WORKS, PLAYER_KEYS, ...TILE_COLLECTIONS]});
