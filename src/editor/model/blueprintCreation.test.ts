import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {blueprintFileText, parseBlueprintFile} from "../../engine/blueprints/blueprintFile";
import type {EditorComponentDescription} from "../editorProtocol";
import {CREATE_BLUEPRINT_LABEL, FALLBACK_BLUEPRINT_CATEGORY, newBlueprintCategoryOf, newBlueprintDocument} from "./blueprintCreation";
import {NEW_BLUEPRINT_NAME} from "./blueprintNaming";
import {ProjectPanel} from "./projectPanel";
import {BLUEPRINTS_OPEN_IN_APP_EDITOR_TEXT} from "./projectOpening";
import {projectPanelFixture} from "./projectPanelTestHarness";
import type {ProjectPanelFixture} from "./projectPanelTestHarness";

const FOLDER = "blueprints";
const PROJECT_CATEGORY = "Panel fixture";
const NO_REBUILDS = false;
const HEALTH: EditorComponentDescription = {typeName: "Health", persistence: "fields", fields: [], inferred: false, category: "Game"};
const FILES = {
    "blueprints/mover.blueprint.json": blueprintFileText(newBlueprintDocument("Mover", "Game")),
    "blueprints/broken.blueprint.json": "{",
};

const fixtures: ProjectPanelFixture[] = [];

afterEach(() => {
    for (const fixture of fixtures.splice(0)) {
        fixture.panel.dispose();
        fixture.workspace.stop();
    }
});

async function opened(files: Readonly<Record<string, string>> = FILES): Promise<ProjectPanelFixture> {
    const fixture = await projectPanelFixture(files);
    fixture.workspace.schemas.set(HEALTH.typeName, HEALTH);
    fixtures.push(fixture);
    return fixture;
}

function panelOpeningInto(fixture: ProjectPanelFixture, opened: string[]): ProjectPanel {
    const panel = new ProjectPanel(fixture.workspace, {prompts: fixture.prompts, rebuildsOnCodeChange: NO_REBUILDS, openBlueprint: path => opened.push(path)});
    panel.bind();
    return panel;
}

async function problemsFor(fixture: ProjectPanelFixture, names: readonly string[]): Promise<readonly (string | undefined)[]> {
    fixture.prompts.textAnswer = undefined;
    await fixture.panel.createBlueprint(FOLDER);
    const validate = fixture.prompts.askedTexts[fixture.prompts.askedTexts.length - 1].validate;
    return names.map(name => validate?.(name));
}

describe("New Blueprint", () => {
    test("writes the canonical empty graph with a Tick node, named after the answer, opens it, and undo removes it", async () => {
        const fixture = await opened(), openedGraphs: string[] = [];
        const panel = panelOpeningInto(fixture, openedGraphs);
        await panel.reload();
        fixture.prompts.textAnswer = " enemyChaser ";
        await panel.createBlueprint(FOLDER);
        panel.dispose();
        const path = "blueprints/enemyChaser.blueprint.json", text = fixture.files.text(path) ?? "";
        const document = parseBlueprintFile(text, path);
        expect([text, document.component.name, document.nodes.map(node => node.type), openedGraphs]).toEqual([blueprintFileText(newBlueprintDocument("EnemyChaser", PROJECT_CATEGORY)), "EnemyChaser", ["event.tick"], [path]]);
        expect([document.component.requires, document.variables, document.settings, fixture.workspace.undo.undoLabel]).toEqual([[], [], {after: [], before: [], roles: "ClientAndServer", predicted: false}, CREATE_BLUEPRINT_LABEL]);
        await fixture.workspace.undoLast();
        expect(fixture.files.files.has(path)).toBe(false);
    });

    test("the name must be a component name that no component, resource or other graph declares, with its file free", async () => {
        const fixture = await opened({...FILES, "blueprints/boss.blueprint.json": "{}"});
        const [badStart, badCharacter, component, graph, started, file, fine] = await problemsFor(fixture, ["9lives", "enemy-chaser", "health", "Mover", "MoverStarted", "boss", "Chaser"]);
        expect([badStart, badCharacter]).toEqual([
            "\"9lives\" must start with a letter and hold only letters, digits and underscores, such as EnemyChaser",
            "\"Enemy-chaser\" must start with a letter and hold only letters, digits and underscores, such as EnemyChaser",
        ]);
        expect([component, graph, started, file, fine]).toEqual([
            "Health is already the name of a component, resource, system or blueprint",
            "Mover is already the name of a component, resource, system or blueprint",
            "MoverStarted is already the name of a component, resource, system or blueprint",
            "blueprints/boss.blueprint.json already exists",
            undefined,
        ]);
    });

    test("suggests a free name, and an answer that fails the checks only warns", async () => {
        const fixture = await opened({...FILES, "blueprints/newBlueprint.blueprint.json": "{}"});
        fixture.prompts.textAnswer = "Mover";
        await fixture.panel.createBlueprint(FOLDER);
        const prompt = fixture.prompts.askedTexts[0];
        expect([prompt.initialValue, fixture.workspace.status.level, fixture.files.text("blueprints/mover.blueprint.json")]).toEqual([`${NEW_BLUEPRINT_NAME}2`, "warn", FILES["blueprints/mover.blueprint.json"]]);
    });

    test("without a blueprint editor in the host it says where graphs open", async () => {
        const fixture = await opened();
        fixture.prompts.textAnswer = "Chaser";
        await fixture.panel.createBlueprint("");
        expect([fixture.files.files.has("chaser.blueprint.json"), fixture.workspace.status.text]).toEqual([true, `Created chaser.blueprint.json; ${BLUEPRINTS_OPEN_IN_APP_EDITOR_TEXT}`]);
    });

    test("the category is the project name, or Blueprints for a project without one", () => {
        expect([newBlueprintCategoryOf(" Space Game "), newBlueprintCategoryOf(" ")]).toEqual(["Space Game", FALLBACK_BLUEPRINT_CATEGORY]);
    });
});
