import {LoopMode} from "./loopMode";

export function loopModeSchemaMembers(): Readonly<Record<string, LoopMode>> {
    return {Once: LoopMode.Once, Loop: LoopMode.Loop, PingPong: LoopMode.PingPong};
}
