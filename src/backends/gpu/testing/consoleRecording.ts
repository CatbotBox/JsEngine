import {afterEach} from "../../../engine/testing/harness";
import {ConsoleRecorder} from "./consoleRecorder";

export function consoleRecorderPerTest(): () => ConsoleRecorder {
    const recorders: ConsoleRecorder[] = [];
    afterEach(() => {
        for (const recorder of recorders.splice(0)) recorder.detach();
    });
    return () => {
        const recorder = new ConsoleRecorder();
        recorders.push(recorder);
        return recorder;
    };
}
