import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, EntityQuery, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {UiButton, UiEvents, UiInteractable, UiPopup, UiText, UiTooltip} from "@jsengine/engine/ui";
import {parseShortcut} from "../../model/commandRegistry";
import {gameViewAspectMenu, snapMenu} from "../../model/editorMenus";
import {editorSessionOf} from "../../model/editorSession";
import {FakeEditorWorld} from "../../model/fakeEditorWorld";
import {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import {GAME_VIEW_ASPECT_STORAGE_KEY} from "../../model/gameViewAspect";
import {PAUSE_COMMAND_ID, PLAY_COMMAND_ID, PLAY_SHORTCUT, STEP_COMMAND_ID} from "../../model/playModeRules";
import {NO_PROJECT_OPEN_REASON} from "../../model/projectClosing";
import {PROJECT_WORLD_NOT_RUNNING} from "../../model/projectPlayWorld";
import {projectWorldTargetProblem} from "../../model/projectWorldTargets";
import {TARGET_TITLE} from "../../model/toolbarTexts";
import type {GameTarget} from "../../project/editorSettings";
import type {ProjectEntry, ProjectFileSystem} from "../../project/projectFileSystem";
import {CommandUiMenu} from "./commandMenuItems";
import {EditorAppCommandButton, EditorAppPlayState} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppToolbarMenu} from "./menuComponents";
import {EditorAppToolbarSystem} from "./toolbar";
import {EditorAppToolbarMenuSystem} from "./toolbarMenus";

const NO_POSITION = 0;
const PROJECT = {name: "Fixture", startScene: null};
const NO_ENTRIES: readonly ProjectEntry[] = [];
const FILES = {rootLabel: "fixture", list: () => Promise.resolve(NO_ENTRIES)} as unknown as ProjectFileSystem;
const MOVE_2D_STEPS = 0;
const THIRD_STEP = 2;
const TERMINAL: GameTarget = {target: "terminal", backend: "cells"};
const WINDOW_PIXELS: GameTarget = {target: "window", backend: "pixels"};

interface ButtonLook {
    readonly label: string;
    readonly disabled: boolean;
    readonly tinted: boolean;
}

function settled(): Promise<void> {
    return new Promise(done => setTimeout(done, 0));
}

describe("EditorAppToolbarSystem (toolbar buttons and dropdowns over the shared editor commands)", () => {
    let world: World;
    let project: EditorAppProject;
    let events: UiEvents;
    let session: FakeProjectWorldSession;

    function button(name: string, command: string): Entity {
        return world.entityManager.createEntity(name, [new UiButton(), new UiTooltip(), Object.assign(new EditorAppCommandButton(), {command})]);
    }

    function menuButton(name: string, menu: string): Entity {
        return world.entityManager.createEntity(name, [new UiButton(), new UiTooltip(), Object.assign(new EditorAppToolbarMenu(), {menu})]);
    }

    function look(entity: Entity): ButtonLook {
        const entityManager = world.entityManager;
        return {
            label: entityManager.getComponent<UiText>(entity, UiText)!.text,
            disabled: entityManager.getComponent<UiInteractable>(entity, UiInteractable)!.disabled,
            tinted: entityManager.getComponent<UiButton>(entity, UiButton)!.background !== TextColor.DEFAULT,
        };
    }

    function tooltipOf(entity: Entity): string {
        return world.entityManager.getComponent<UiTooltip>(entity, UiTooltip)!.text;
    }

    async function settle(): Promise<void> {
        world.step();
        events.clear();
        await settled();
        world.step();
    }

    async function click(entity: Entity): Promise<void> {
        events.emit("click", entity, entity, NO_POSITION, NO_POSITION);
        await settle();
    }

    function popupsAnchoredTo(entity: Entity): number {
        let count = 0;
        new EntityQuery(world, [UiPopup]).stream({read: {popup: UiPopup}}).forEach(({popup}) => {
            if (popup.anchor === entity) count++;
        });
        return count;
    }

    async function attachWorkspace(): Promise<void> {
        session.editorSession = editorSessionOf({client: new FakeEditorWorld().client, events: project.workspaceHost.events}, {files: FILES, project: PROJECT});
        project.session = session;
        project.worldChanged("started");
        await settle();
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [EditorAppToolbarSystem, EditorAppToolbarMenuSystem]);
        project = world.resources.getOrCreate(EditorAppProject);
        events = world.resources.getOrCreate(UiEvents);
        session = new FakeProjectWorldSession("pixels");
    });

    afterEach(() => project.dispose());

    test("without a running project world the play buttons are disabled and the state says why; Ctrl+P is bound to Play", () => {
        const play = button("play", PLAY_COMMAND_ID), pause = button("pause", PAUSE_COMMAND_ID);
        const state = world.entityManager.createEntity("state", [new UiText(), new EditorAppPlayState()]);
        world.step();
        expect([look(play), look(pause)]).toEqual([{label: "Play", disabled: true, tinted: false}, {label: "Pause", disabled: true, tinted: false}]);
        expect(world.entityManager.getComponent<UiText>(state, UiText)!.text).toBe(PROJECT_WORLD_NOT_RUNNING);
        expect(tooltipOf(play)).toBe(`Play: ${PROJECT_WORLD_NOT_RUNNING}`);
        expect(project.commands.registry.commandFor(parseShortcut(PLAY_SHORTCUT))?.id).toBe(PLAY_COMMAND_ID);
    });

    test("Play enters play mode with the Stop label and tint, Pause tints while paused, and Step runs one tick", async () => {
        const play = button("play", PLAY_COMMAND_ID), pause = button("pause", PAUSE_COMMAND_ID), step = button("step", STEP_COMMAND_ID);
        project.session = session;
        await click(play);
        expect([look(play), look(pause)]).toEqual([{label: "Stop", disabled: false, tinted: true}, {label: "Pause", disabled: false, tinted: false}]);
        await click(pause);
        expect(look(pause).tinted).toBe(true);
        await click(step);
        await click(play);
        expect(session.requests.map(request => request.op === "setMode" ? request.mode : request.op)).toEqual(["play", "paused", "step", "edit"]);
    });

    test("tool, handle and snap buttons show the workspace's state and set it", async () => {
        const hand = button("hand", "tools.hand"), move = button("move", "tools.move");
        const pivot = button("pivot", "tools.togglePivotCenter"), snap = button("snap", "tools.toggleSnap");
        await attachWorkspace();
        expect([look(hand).tinted, look(move).tinted, look(pivot).label, look(snap).tinted]).toEqual([false, true, "Center", false]);
        await click(hand);
        await click(pivot);
        await click(snap);
        const workspace = project.workspace!;
        expect([workspace.tool, workspace.handleModes.position, workspace.snapEnabled]).toEqual(["hand", "pivot", true]);
        expect([look(hand).tinted, look(move).tinted, look(pivot).label, look(snap).tinted]).toEqual([true, false, "Pivot", true]);
        expect(tooltipOf(hand)).toBe("Hand (Q): Drag to pan the Scene view");
    });

    test("Target names the project world's target and lists every target, those the app cannot show disabled with why; a choice switches the world", async () => {
        const target = menuButton("target", "gameTarget");
        world.step();
        expect([look(target), tooltipOf(target)]).toEqual([{label: "No target ▾", disabled: true, tinted: false}, `${TARGET_TITLE}: ${NO_PROJECT_OPEN_REASON}`]);
        await attachWorkspace();
        expect([look(target), tooltipOf(target)]).toEqual([{label: "Web (Pixels) ▾", disabled: false, tinted: false}, TARGET_TITLE]);
        await click(target);
        expect(popupsAnchoredTo(target)).toBe(1);
        const items = new CommandUiMenu(project.commands.gameTarget.menuEntries).items;
        const terminal = items.find(item => item.label === "Terminal")!;
        const windowPixels = items.find(item => item.label === "Window")!.items!.find(item => item.label === "Pixels")!;
        expect([terminal.disabled, terminal.disabledReason, windowPixels.disabled]).toEqual([true, projectWorldTargetProblem("pixels", TERMINAL), false]);
        events.emit("choose", target, target, NO_POSITION, NO_POSITION).id = windowPixels.id;
        await settle();
        expect([session.switchedTo, look(target).label]).toEqual([[WINDOW_PIXELS], "Window (Pixels) ▾"]);
    });

    test("Aspect shows the chosen Game view aspect and a choice keeps it in the app's storage", async () => {
        const aspect = menuButton("aspect", "gameViewAspect");
        world.step();
        expect(look(aspect)).toEqual({label: "Free Aspect ▾", disabled: false, tinted: false});
        await click(aspect);
        const fourByThree = new CommandUiMenu(gameViewAspectMenu(project.commands)).items.find(item => item.label === "4:3")!;
        events.emit("choose", aspect, aspect, NO_POSITION, NO_POSITION).id = fourByThree.id;
        await settle();
        expect([look(aspect).label, project.storage.read(GAME_VIEW_ASPECT_STORAGE_KEY)]).toEqual(["4:3 ▾", "4:3"]);
    });

    test("Steps opens the snap step menu and a choice sets the workspace's step", async () => {
        const steps = menuButton("steps", "snapSteps");
        await attachWorkspace();
        expect(look(steps)).toEqual({label: "Steps ▾", disabled: false, tinted: false});
        await click(steps);
        expect(popupsAnchoredTo(steps)).toBe(1);
        const choice = new CommandUiMenu(snapMenu(project.commands)).items[MOVE_2D_STEPS].items![THIRD_STEP];
        const chosenStep = project.commands.tools.snapStep.choices().filter(option => option.kind === "move2d")[THIRD_STEP].step;
        events.emit("choose", steps, steps, NO_POSITION, NO_POSITION).id = choice.id;
        await settle();
        expect(project.workspace!.snapSteps.move2d).toBe(chosenStep);
    });
});
