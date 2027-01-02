import {SystemGroup} from "./systemGroup";
import {InputSystem} from "../input/inputSystem";
import type {System, SystemCtor} from "./system";

export class BeforeTranslationSystemGroup extends SystemGroup {
    override updateAfter(): readonly SystemCtor<System>[] {
        return [InputSystem];
    }
}
