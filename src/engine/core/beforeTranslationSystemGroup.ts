import {SystemGroup} from "./systemGroup";
import {InputSystem} from "../input/inputSystem";
import {GcSystem} from "./gcSystem";
import type {System, SystemCtor} from "./system";

export class BeforeTranslationSystemGroup extends SystemGroup {
    override updateAfter(): readonly SystemCtor<System>[] {
        return [InputSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [GcSystem];
    }
}
