import {SystemGroup} from "./systemGroup";
import {RootSystemGroup} from "./rootSystemGroup";

const BEFORE_TRANSLATION_SYSTEM_GROUP_PRIORITY = -1;

export class BeforeTranslationSystemGroup extends SystemGroup {
    protected override systemGroup() {
        return RootSystemGroup;
    }

    override priority(): number {
        return BEFORE_TRANSLATION_SYSTEM_GROUP_PRIORITY;
    }
}
