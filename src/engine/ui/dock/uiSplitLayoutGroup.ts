import {SystemGroup} from "../../core/systemGroup";
import type {System, SystemCtor} from "../../core/system";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiLayoutSystem} from "../node/uiLayoutSystem";

export class UiSplitLayoutGroup extends SystemGroup {
    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiDrawListSystem];
    }
}
