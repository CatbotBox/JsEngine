import {gameMessage} from "@jsengine/engine/network";
import {SAVED_COUNT, savedRecord} from "@jsengine/engine/saveData";

const THROW_MESSAGE_NUMBER = 3;
const THROWS_PER_SECOND = 4;

export const THROW_AWAY = gameMessage({number: THROW_MESSAGE_NUMBER, name: "throw away", shape: savedRecord({place: SAVED_COUNT}), perSecond: THROWS_PER_SECOND});
