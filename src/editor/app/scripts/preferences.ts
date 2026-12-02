import type {UiEvents} from "@jsengine/engine/ui";
import {uiScaleChoices} from "../../model/uiScaleChoices";
import {EditorAppDialogSystem} from "./dialogSystem";
import type {EditorAppDialogKind} from "./editorAppDialogs";
import type {EditorAppProject} from "./editorAppProject";
import {spawnPreferencesModal} from "./preferencesModal";
import type {PreferencesModal} from "./preferencesModal";
import {selectedIn} from "./widgetValues";
import {appliedUiScale, applyStoredUiScale, setUiScalePreference, uiScaleUnavailableReason} from "./uiScalePreference";

export class EditorAppPreferencesSystem extends EditorAppDialogSystem<PreferencesModal> {
    protected readonly kind: EditorAppDialogKind = "preferences";
    private _storedScaleApplied = false;

    override onUpdate(): void {
        if (!this._storedScaleApplied) {
            this._storedScaleApplied = true;
            applyStoredUiScale(this.world);
        }
        super.onUpdate();
    }

    protected spawn(project: EditorAppProject): PreferencesModal {
        const world = this.world;
        return spawnPreferencesModal(world, {uiScale: appliedUiScale(world), uiScaleUnavailableReason: uiScaleUnavailableReason(world), snapSteps: project.workspace?.snapSteps});
    }

    protected follow(shown: PreferencesModal, events: UiEvents, project: EditorAppProject): void {
        if (events.clicked(shown.close)) {
            this.close();
            return;
        }
        const factor = events.changed(shown.scale) ? uiScaleChoices()[selectedIn(this.world, shown.scale)]?.factor : undefined;
        if (factor !== undefined) setUiScalePreference(this.world, factor);
        for (const [dropdown, snap] of shown.snaps) {
            const step = events.changed(dropdown) ? snap.steps[selectedIn(this.world, dropdown)] : undefined;
            if (step !== undefined) project.workspace?.setSnapStep({kind: snap.kind, step});
        }
    }
}
