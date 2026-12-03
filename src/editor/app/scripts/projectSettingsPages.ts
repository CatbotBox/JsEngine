import type {ProjectSettingsServices} from "../../model/projectSettingsModel";
import type {ProjectSettingsTabName} from "../../model/projectSettingsTexts";
import {CachedNetworkPlaySettings, serverNetworkPlaySettings} from "../../project/networkPlaySettings";
import type {EditorAppProject} from "./editorAppProject";
import {buildInputMapPage} from "./inputMapPage";
import {buildManifestPage} from "./manifestPage";
import {buildNetworkPage} from "./networkPage";
import {buildRenderPage} from "./renderPage";
import type {SettingsPage} from "./settingsPage";
import type {SettingsPageContext} from "./settingsPageContext";

export const SETTINGS_NEED_PROJECT = "Open a project to edit its settings";

export const PROJECT_SETTINGS_PAGES: Readonly<Record<ProjectSettingsTabName, (context: SettingsPageContext) => SettingsPage>> = {
    manifest: buildManifestPage,
    inputMap: buildInputMapPage,
    render: buildRenderPage,
    network: buildNetworkPage,
};

export function projectSettingsServicesOf(project: EditorAppProject): ProjectSettingsServices {
    const workspace = () => {
        const found = project.workspace;
        if (found === undefined) throw new Error(SETTINGS_NEED_PROJECT);
        return found;
    };
    const server = project.session?.services;
    return {
        files: () => workspace().session.files,
        report: (level, text) => project.notice(level, text),
        manifestSaved: () => workspace().scenes.manifestChanged(),
        ...(server === undefined ? {} : {generate: () => server.generate(), networkPlay: new CachedNetworkPlaySettings(serverNetworkPlaySettings(server))}),
    };
}
