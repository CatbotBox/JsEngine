import {beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {UiButton, UiEvents, UiInteractable, UiShortcut, UiText} from "@jsengine/engine/ui";
import {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import {PAUSE_COMMAND_ID, PLAY_COMMAND_ID, PLAY_SHORTCUT, STEP_COMMAND_ID} from "../../model/playModeRules";
import {PROJECT_WORLD_NOT_RUNNING} from "../../model/projectPlayWorld";
import {EditorAppCommandButton, EditorAppPlayState} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppToolbarSystem} from "./toolbar";

const NO_POSITION = 0;

interface ButtonLook {
    readonly label: string;
    readonly disabled: boolean;
    readonly tinted: boolean;
}

function settled(): Promise<void> {
    return new Promise(done => setTimeout(done, 0));
}

describe("EditorAppToolbarSystem (Play, Pause and Step over the project's world)", () => {
    let world: World;
    let project: EditorAppProject;
    let events: UiEvents;
    let root: Entity;
    let play: Entity;
    let pause: Entity;
    let step: Entity;
    let state: Entity;

    function button(name: string, command: string): Entity {
        return world.entityManager.createEntity(name, [new UiButton(), Object.assign(new EditorAppCommandButton(), {command})]);
    }

    function look(entity: Entity): ButtonLook {
        const entityManager = world.entityManager;
        return {
            label: entityManager.getComponent<UiText>(entity, UiText)!.text,
            disabled: entityManager.getComponent<UiInteractable>(entity, UiInteractable)!.disabled,
            tinted: entityManager.getComponent<UiButton>(entity, UiButton)!.background !== TextColor.DEFAULT,
        };
    }

    function stateText(): string {
        return world.entityManager.getComponent<UiText>(state, UiText)!.text;
    }

    async function click(entity: Entity): Promise<void> {
        events.emit("click", entity, entity, NO_POSITION, NO_POSITION);
        await settle();
    }

    async function shortcut(name: string): Promise<void> {
        events.emit("shortcut", root, root, NO_POSITION, NO_POSITION).name = name;
        await settle();
    }

    async function settle(): Promise<void> {
        world.step();
        events.clear();
        await settled();
        world.step();
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [EditorAppToolbarSystem]);
        project = world.resources.getOrCreate(EditorAppProject);
        events = world.resources.getOrCreate(UiEvents);
        root = world.entityManager.createEntity("editor", [Object.assign(new UiShortcut(), {chord: PLAY_SHORTCUT, name: PLAY_COMMAND_ID})]);
        play = button("play", PLAY_COMMAND_ID);
        pause = button("pause", PAUSE_COMMAND_ID);
        step = button("step", STEP_COMMAND_ID);
        state = world.entityManager.createEntity("state", [new UiText(), new EditorAppPlayState()]);
    });

    test("without a running project world every button is disabled and the state says why", () => {
        world.step();
        expect([look(play), look(pause), look(step)]).toEqual([
            {label: "Play", disabled: true, tinted: false},
            {label: "Pause", disabled: true, tinted: false},
            {label: "Step", disabled: true, tinted: false},
        ]);
        expect(stateText()).toBe(PROJECT_WORLD_NOT_RUNNING);
    });

    test("a click on Play enters play mode: the button reads Stop with the play tint; Stop goes back to edit mode", async () => {
        const session = new FakeProjectWorldSession("pixels");
        project.session = session;
        world.step();
        expect([look(play), stateText()]).toEqual([{label: "Play", disabled: false, tinted: false}, "Editing"]);
        await click(play);
        expect([look(play), look(pause), stateText()]).toEqual([{label: "Stop", disabled: false, tinted: true}, {label: "Pause", disabled: false, tinted: false}, "Playing (tick 0)"]);
        await click(play);
        expect(session.requests).toEqual([{op: "setMode", mode: "play"}, {op: "setMode", mode: "edit"}]);
        expect(look(play)).toEqual({label: "Play", disabled: false, tinted: false});
    });

    test("Pause tints while paused, Step runs one tick, and the Play shortcut toggles like a click", async () => {
        const session = new FakeProjectWorldSession("pixels");
        project.session = session;
        await click(pause);
        expect([look(pause).tinted, stateText()]).toEqual([true, "Paused (tick 0)"]);
        await click(step);
        expect(stateText()).toBe("Paused (tick 1)");
        await shortcut(PLAY_COMMAND_ID);
        expect(session.requests.map(request => request.op === "setMode" ? request.mode : request.op)).toEqual(["paused", "step", "edit"]);
    });

    test("a stopped world disables Play from edit mode and shows the error", () => {
        project.session = new FakeProjectWorldSession("pixels");
        project.receive({kind: "worldStopped", error: "boom"});
        world.step();
        expect(look(play).disabled).toBe(true);
        expect(stateText()).toBe("World stopped: boom");
    });
});
