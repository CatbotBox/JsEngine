import {gameMessage} from "@jsengine/engine/network";
import {SAVED_COUNT, savedRecord} from "@jsengine/engine/saveData";

const PHRASES_PER_SECOND = 0.5;
const PHRASES_AT_ONCE = 3;
const PHRASE_MESSAGE_NUMBER = 1;

export const PHRASE = gameMessage({number: PHRASE_MESSAGE_NUMBER, name: "phrase", shape: savedRecord({phrase: SAVED_COUNT}), perSecond: PHRASES_PER_SECOND, atOnce: PHRASES_AT_ONCE});
