import type {Entity} from "@jsengine/engine/core";
import type {EditorFieldValue} from "../../editorProtocol";
import {audioPreviewParts, showAudioPreview} from "./audioPreviewButton";
import {sharedAssetPathOf} from "./choiceDrawers";
import {CompoundDrawer, WHOLE_VALUE_PART} from "./compoundDrawer";
import type {DrawerContext, InspectorDrawer} from "./inspectorDrawer";

class AudioClipDrawer extends CompoundDrawer {
    private readonly preview: Entity;
    private shownPath: string | undefined;

    public constructor(private readonly context: DrawerContext, picker: InspectorDrawer, values: readonly EditorFieldValue[]) {
        super([{drawer: picker, ...WHOLE_VALUE_PART}]);
        this.preview = context.spawn("audioPreview", audioPreviewParts());
        this.shownPath = sharedAssetPathOf(values);
    }

    public override update(): void {
        super.update();
        showAudioPreview(this.context.world, this.preview, this.shownPath);
    }

    protected override showOwn(values: readonly EditorFieldValue[]): boolean {
        this.shownPath = sharedAssetPathOf(values);
        return true;
    }
}

export function audioClipDrawer(context: DrawerContext, picker: InspectorDrawer, values: readonly EditorFieldValue[]): InspectorDrawer {
    return new AudioClipDrawer(context, picker, values);
}
