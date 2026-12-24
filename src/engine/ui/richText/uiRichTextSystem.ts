import {System, Unchanged} from "../../core";
import type {SystemCtor} from "../../core";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {UiContentDrawers} from "../node/uiContentDrawers";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import {UiText} from "../node/uiText";
import {RichTextFlow} from "./richTextFlow";
import {UiRichText} from "./uiRichText";
import {UiRichTextDrawer} from "./uiRichTextDrawer";
import {UiRichTextState} from "./uiRichTextState";

const RICH_TEXT_COMPONENTS = {read: {richText: UiRichText}, write: {state: UiRichTextState, text: UiText}};

export class UiRichTextSystem extends System {
    private readonly _texts = this.createEntityQuery([UiRichText, UiRichTextState, UiText]);
    private readonly _changedTexts = {includeDisabled: true as const, filterLastUpdated: 0, filterBlackList: [UiRichTextState, UiText], structuralFilter: "additions" as const};
    private readonly _drawer = new UiRichTextDrawer(this);

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override derivesOnlyPresentation(): boolean {
        return true;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._texts);
        this.world.resources.getOrCreate(UiContentDrawers).add(this._drawer);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiContentDrawers)?.remove(this._drawer);
    }

    onUpdate() {
        this._changedTexts.filterLastUpdated = this.lastUpdateStamp;
        this._texts.stream(RICH_TEXT_COMPONENTS, this._changedTexts).consume(({richText, state, text}) => {
            const flow = state.flow;
            if (flow !== undefined && flow.spans === richText.spans && flow.wrap === richText.wrap && text.formatted === flow) return Unchanged;
            state.flow = new RichTextFlow(richText.spans, richText.wrap);
            text.formatted = state.flow;
            text.wrap = richText.wrap;
            return undefined;
        });
    }
}
