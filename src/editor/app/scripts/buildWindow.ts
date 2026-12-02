import {PROJECT_MANIFEST_FILE} from "@jsengine/engine/project";
import type {UiEvents} from "@jsengine/engine/ui";
import {buildActionsBlocked, buildNoticeText, buildReportLines, buildTargetStatusText} from "../../model/buildTargetStatus";
import {BuildWindowModel} from "../../model/buildWindowModel";
import type {BuildWindowServices} from "../../model/buildWindowModel";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import type {ProjectServerServices} from "../../model/projectServerServices";
import {BUILD_WINDOW_WIDTH, spawnBuildWindowModal} from "./buildWindowModal";
import type {BuildWindowModal} from "./buildWindowModal";
import {NO_TEXT, showDisabled, showEnabled, showText, showWrappedText} from "./dialogTree";
import {EditorAppDialogSystem} from "./dialogSystem";
import type {EditorAppDialogKind} from "./editorAppDialogs";
import type {EditorAppProject} from "./editorAppProject";

export const BUILD_NEEDS_PROJECT = "Open a project to build it";

const LINE_BREAK = "\n";

function buildServicesOf(project: EditorAppProject): BuildWindowServices {
    const workspace = (): EditorWorkspace => {
        const found = project.workspace;
        if (found === undefined) throw new Error(BUILD_NEEDS_PROJECT);
        return found;
    };
    const server = (): ProjectServerServices => {
        const found = project.session?.services;
        if (found === undefined) throw new Error(BUILD_NEEDS_PROJECT);
        return found;
    };
    return {
        readManifest: async () => await workspace().session.files.readText(PROJECT_MANIFEST_FILE),
        targetReport: async target => await server().targetReport(target),
        packageProject: async () => await server().packageProject(),
        log: (level, text) => project.workspace?.log(level, text),
    };
}

export class EditorAppBuildWindowSystem extends EditorAppDialogSystem<BuildWindowModal> {
    protected readonly kind: EditorAppDialogKind = "build";
    private _model: BuildWindowModel | undefined;
    private _unavailableReason: string | undefined;

    protected spawn(project: EditorAppProject): BuildWindowModal {
        const model = this._model = new BuildWindowModel(buildServicesOf(project));
        this._unavailableReason = project.session?.services?.buildUnavailableReason;
        void model.load();
        return spawnBuildWindowModal(this.world);
    }

    protected override forgotten(): void {
        this._model = undefined;
    }

    protected follow(shown: BuildWindowModal, events: UiEvents): void {
        const model = this._model;
        if (model === undefined) return;
        if (events.clicked(shown.close)) {
            this.close();
            return;
        }
        if (events.clicked(shown.buildAll)) void model.buildAll();
        for (const row of shown.rows) {
            if (events.clicked(row.build)) void model.build(row.target);
            if (row.packageButton !== undefined && events.clicked(row.packageButton)) void model.packageWindow();
        }
        this.showState(shown, model);
    }

    private showState(shown: BuildWindowModal, model: BuildWindowModel): void {
        const world = this.world;
        const blocked = buildActionsBlocked(model, this._unavailableReason);
        const notice = buildNoticeText(model, this._unavailableReason);
        showWrappedText(world, shown.notice, notice, BUILD_WINDOW_WIDTH);
        showEnabled(world, shown.notice, notice.length > 0);
        showEnabled(world, shown.loading, !model.loaded);
        showDisabled(world, shown.buildAll, blocked || model.targets.length === 0);
        for (const row of shown.rows) {
            const report = model.reportOf(row.target);
            const details = report === undefined ? NO_TEXT : buildReportLines(report).join(LINE_BREAK);
            showEnabled(world, row.block, model.targets.includes(row.target));
            showText(world, row.status, buildTargetStatusText(model, row.target));
            showWrappedText(world, row.details, details, BUILD_WINDOW_WIDTH);
            showEnabled(world, row.details, details.length > 0);
            showDisabled(world, row.build, blocked);
            if (row.packageButton !== undefined) showDisabled(world, row.packageButton, blocked);
        }
    }
}
