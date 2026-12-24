import {UiEvents} from "@jsengine/engine/ui";
import {dataAssetText} from "../../model/dataAssetDrafts";
import {EditorAppDataAssetsPanel} from "./dataAssetsPanelState";
import {showText} from "./dialogTree";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {PAUSE_TEXT, PLAY_TEXT} from "./particlePreviewParts";

export class EditorAppParticlePreviewSystem extends EditorAppSystem {
    onUpdate(): void {
        const {resources} = this.world, shown = resources.tryGet(EditorAppDataAssetsPanel)?.particlePreview;
        if (shown === undefined) return;
        const {preview, restart, pause, step, status} = shown, events = resources.tryGet(UiEvents);
        if (events?.clicked(restart) === true) preview.restart();
        if (events?.clicked(pause) === true) preview.togglePause();
        if (events?.clicked(step) === true) preview.step();
        const draft = resources.tryGet(EditorAppProject)?.dataAssets?.openDrafts.get(preview.path);
        if (draft !== undefined) preview.show(dataAssetText(draft, draft.fields));
        preview.update();
        showText(this.world, pause, preview.paused ? PLAY_TEXT : PAUSE_TEXT);
        showText(this.world, status, preview.status);
    }
}
