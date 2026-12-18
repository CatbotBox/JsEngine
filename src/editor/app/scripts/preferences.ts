import {UiTextField} from "@jsengine/engine/ui";
import type {UiEvents} from "@jsengine/engine/ui";
import {displayNameOf, storedDisplayName, storeDisplayName} from "../../model/displayName";
import {uiScaleChoices} from "../../model/uiScaleChoices";
import {EditorAppDialogSystem} from "./dialogSystem";
import type {EditorAppDialogKind} from "./editorAppDialogs";
import {EditorAppProject} from "./editorAppProject";
import {spawnPreferencesModal} from "./preferencesModal";
import type {PreferencesModal} from "./preferencesModal";
import {selectedIn} from "./widgetValues";
import {appliedUiScale, applyStoredUiScale, setUiScalePreference, uiScaleUnavailableReason} from "./uiScalePreference";

function displayNameIn(project: EditorAppProject): string | null {
    return project.workspace?.displayName ?? storedDisplayName(project.storage);
}

function setDisplayName(project: EditorAppProject, text: string): void {
    const workspace = project.workspace;
    if (workspace !== undefined) workspace.setDisplayName(text);
    else storeDisplayName(project.storage, text);
}

export class EditorAppPreferencesSystem extends EditorAppDialogSystem<PreferencesModal> {
    protected readonly kind: EditorAppDialogKind = "preferences";
    private _storedScaleApplied = false;
    private _typedName: string | undefined;

    override onUpdate(): void {
        if (!this._storedScaleApplied) {
            this._storedScaleApplied = true;
            applyStoredUiScale(this.world);
        }
        super.onUpdate();
    }

    protected spawn(project: EditorAppProject): PreferencesModal {
        const world = this.world;
        this._typedName = undefined;
        return spawnPreferencesModal(world, {
            uiScale: appliedUiScale(world),
            uiScaleUnavailableReason: uiScaleUnavailableReason(world),
            displayName: displayNameIn(project),
            snapSteps: project.workspace?.snapSteps,
        });
    }

    protected follow(shown: PreferencesModal, events: UiEvents, project: EditorAppProject): void {
        if (events.changed(shown.displayName) || events.submitted(shown.displayName)) this._typedName = this.entityManager.getComponent<UiTextField>(shown.displayName, UiTextField)?.text;
        if (events.submitted(shown.displayName)) this.commitTypedName();
        if (events.clicked(shown.close)) {
            this.close();
            return;
        }
        if (events.clicked(shown.fileIcons)) project.dialogs.request("fileIcons");
        const factor = events.changed(shown.scale) ? uiScaleChoices()[selectedIn(this.world, shown.scale)]?.factor : undefined;
        if (factor !== undefined) setUiScalePreference(this.world, factor);
        for (const [dropdown, snap] of shown.snaps) {
            const step = events.changed(dropdown) ? snap.steps[selectedIn(this.world, dropdown)] : undefined;
            if (step !== undefined) project.workspace?.setSnapStep({kind: snap.kind, step});
        }
    }

    protected override forgotten(): void {
        this.commitTypedName();
    }

    private commitTypedName(): void {
        const typed = this._typedName;
        this._typedName = undefined;
        const project = this.world.resources.tryGet(EditorAppProject);
        if (typed === undefined || project === undefined || displayNameOf(typed) === displayNameIn(project)) return;
        setDisplayName(project, typed);
    }
}
