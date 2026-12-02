import type {EditorClient} from "../../model/editorClient";
import {editorSessionOf} from "../../model/editorSession";
import {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import type {ProjectFileSystem} from "../../project/projectFileSystem";
import type {EditorAppProject} from "./editorAppProject";

const FIXTURE_PROJECT = {name: "Fixture", startScene: null};
const PROJECT_WORLD_BACKEND = "pixels";

export function openFakeWorkspace(project: EditorAppProject, client: EditorClient, files: ProjectFileSystem): FakeProjectWorldSession {
    const session = new FakeProjectWorldSession(PROJECT_WORLD_BACKEND);
    session.editorSession = editorSessionOf({client, events: project.workspaceHost.events}, {files, project: FIXTURE_PROJECT});
    project.session = session;
    project.worldChanged("started");
    return session;
}
