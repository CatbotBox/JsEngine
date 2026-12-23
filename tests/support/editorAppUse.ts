import type {DebugWorld} from "../../src/engine/core";
import {EditorAppProject} from "../../src/editor/app/scripts/editorAppProject";
import type {EditorAppDialogKind} from "../../src/editor/app/scripts/editorAppDialogs";
import {openFakeWorkspace} from "../../src/editor/app/scripts/appTestWorkspace";
import {FIELD_ASSET_TYPES, FIELD_SCHEMAS, FIXTURE_FILES, WAYPOINTS} from "../../src/editor/app/scripts/inspectorFieldFixtures";
import {addSampleEntity, INSPECTED_SCHEMAS} from "../../src/editor/app/scripts/inspectorFixtures";
import {InspectorTestFiles} from "../../src/editor/app/scripts/inspectorTestFiles";
import {FakeInspectedWorld} from "../../src/editor/model/fakeInspectedWorld";
import type {StepTicks} from "../../src/toolchain/projectData/headlessSystemOrder";
import {pendingWorkSettled} from "./demoFrameHashScripts";

const DIALOGS: readonly EditorAppDialogKind[] = ["preferences", "fileIcons", "shortcuts", "projectSettings", "build", "sceneChooser"];
const COMMANDS_THAT_SHOW_SOMETHING = /^(view|window|help)\./;
const START_SCREEN_TICKS = 120;
const SETTLES_AFTER_AN_ACTION = 3;
const TICKS_BETWEEN_SETTLES = 4;
const SAMPLE_X = 1;
const SAMPLE_OPACITY = 0.5;
const PATH = [{typeName: WAYPOINTS, fields: {stops: [{label: "a", wait: 1}], home: {x: 0}}}];

export async function useOpenEditorProject(world: DebugWorld, step: StepTicks): Promise<void> {
    const afterAction = async () => {
        for (let settle = 0; settle < SETTLES_AFTER_AN_ACTION; settle++) {
            step(TICKS_BETWEEN_SETTLES);
            await pendingWorkSettled();
        }
    };
    step(START_SCREEN_TICKS);
    const project = world.resources.getOrCreate(EditorAppProject), edited = new FakeInspectedWorld(), files = new InspectorTestFiles();
    edited.schemas.push(...INSPECTED_SCHEMAS, ...FIELD_SCHEMAS);
    edited.assetTypes.push(...FIELD_ASSET_TYPES);
    for (const [path, text] of FIXTURE_FILES) files.texts.set(path, text);
    const sample = addSampleEntity(edited, "sample", SAMPLE_X, SAMPLE_OPACITY), path = edited.addInspected("path", PATH, sample);
    openFakeWorkspace(project, edited.client, files.fileSystem);
    await afterAction();
    for (const entity of [sample, path]) {
        project.workspace!.select([entity]);
        await afterAction();
    }
    for (const dialog of DIALOGS) {
        project.dialogs.request(dialog);
        await afterAction();
    }
    for (const command of project.commands.registry.all()) {
        if (!COMMANDS_THAT_SHOW_SOMETHING.test(command.id)) continue;
        command.runAlone();
        await afterAction();
    }
}
