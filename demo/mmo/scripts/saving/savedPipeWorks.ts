import {SAVED_COUNT, SAVED_FLAG, savedChoice, savedList, savedRecord} from "@jsengine/engine/saveData";
import {savedCollection} from "@jsengine/engine/savedWorlds";
import {PipeShape, PipeWorkStage} from "../pipes/pipeComponents";

export const SAVED_PIPE_WORKS = savedCollection("pipeWorks", savedRecord({
    stage: savedChoice(Object.values(PipeWorkStage)),
    hasOpened: SAVED_FLAG,
    pipes: savedList(savedRecord({column: SAVED_COUNT, row: SAVED_COUNT, shape: savedChoice(Object.values(PipeShape)), turns: SAVED_COUNT})),
}));
