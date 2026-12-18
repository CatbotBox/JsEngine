import {BlueprintViewTestWorld} from "../../src/editor/app/scripts/blueprintViewTestHarness";
import {nodeBoxesOf} from "../../src/editor/app/scripts/blueprintNodeBoxes";
import {EditorAppHostLeavingSystem} from "../../src/editor/app/scripts/hostLeaving";
import type {BlueprintPoint} from "../../src/editor/model/blueprints";
import {GRAPH_PATH, sampleText} from "../../src/editor/model/blueprints/blueprintTestGraph";
import {QUITTING, UNSAVED_CHANGES_PROMPT} from "../../src/editor/model/projectClosing";
import {createSystems, EntityQuery} from "../../src/engine/core";
import type {Entity} from "../../src/engine/core";
import {Key, NO_MODIFIERS, PointerButton} from "../../src/engine/input";
import {HALF} from "../../src/engine/math";
import {MemoryPlatform} from "../../src/engine/testing";
import {UiModal, UiText} from "../../src/engine/ui";

const MOVED_NODE = "tick";
const DRAG_ACROSS = 10;
const DRAG_STEPS = 4;
const COMMAND = {ctrl: true};
const PROMPT_NAME = "choicePrompt";
const PROMPT_TITLE_NAME = `${PROMPT_NAME}.title`;
const PROMPT_MESSAGE_NAME = `${PROMPT_NAME}.message`;
const CANCEL_NAME = `${PROMPT_NAME}.cancel`;
const DISCARD_LABEL = "Quit Without Saving";
const PROMPT_WAIT_STEPS = 20;

function log(message: string): void {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string): void {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

function named(app: BlueprintViewTestWorld, name: string): Entity | undefined {
    let found: Entity | undefined;
    new EntityQuery(app.world, [UiText]).stream({}, {includeEntity: true}).forEach(({entity}) => {
        if (app.world.entityManager.nameOf(entity) === name) found = entity;
    });
    return found;
}

function shownText(app: BlueprintViewTestWorld, name: string): string | undefined {
    const entity = named(app, name);
    return entity === undefined ? undefined : app.component(entity, UiText).text;
}

function modalCount(app: BlueprintViewTestWorld): number {
    return new EntityQuery(app.world, [UiModal]).entityCountIncludingDisabled();
}

function onScreen(app: BlueprintViewTestWorld, local: BlueprintPoint): BlueprintPoint {
    const box = app.project.blueprints.placement.box!;
    return {x: box.left + local.x, y: box.top + local.y};
}

function headerOf(app: BlueprintViewTestWorld, nodeId: string): BlueprintPoint {
    const canvas = app.canvas, box = nodeBoxesOf(canvas.editor.layout!, canvas.view, app.project.blueprints.look.placementStep).get(nodeId)!;
    return onScreen(app, {x: box.left + box.width * HALF, y: box.top + box.header * HALF});
}

async function dragAcross(app: BlueprintViewTestWorld, start: BlueprintPoint): Promise<void> {
    const button = PointerButton.Left;
    await app.frame({type: "pointerMove", ...start, ...NO_MODIFIERS}, {type: "pointerDown", button, ...start, ...NO_MODIFIERS});
    for (let step = 1; step <= DRAG_STEPS; step++) await app.frame({type: "pointerMove", x: start.x + DRAG_ACROSS * step / DRAG_STEPS, y: start.y, ...NO_MODIFIERS});
    await app.frame({type: "pointerUp", button, x: start.x + DRAG_ACROSS, y: start.y, ...NO_MODIFIERS});
}

async function promptShown(app: BlueprintViewTestWorld): Promise<boolean> {
    for (let step = 0; step < PROMPT_WAIT_STEPS && named(app, PROMPT_TITLE_NAME) === undefined; step++) await app.settle();
    return named(app, PROMPT_TITLE_NAME) !== undefined;
}

async function pressQuit(app: BlueprintViewTestWorld): Promise<boolean> {
    await app.frame({type: "keyDown", key: Key.Q, repeat: false, ...NO_MODIFIERS, ...COMMAND}, {type: "keyUp", key: Key.Q, ...NO_MODIFIERS, ...COMMAND});
    return await promptShown(app);
}

async function cancelPrompt(app: BlueprintViewTestWorld): Promise<void> {
    const cancel = named(app, CANCEL_NAME);
    if (cancel !== undefined) await app.click(cancel);
    await app.settle();
}

function discardButtonOf(app: BlueprintViewTestWorld): Entity | undefined {
    const index = QUITTING.choices.findIndex(choice => choice.label === DISCARD_LABEL);
    return named(app, `${PROMPT_NAME}.choice${index}`);
}

async function verifyQuitAsks(): Promise<void> {
    const platform = new MemoryPlatform();
    const app = new BlueprintViewTestWorld(platform, "cells");
    createSystems(app.world, [EditorAppHostLeavingSystem]);
    try {
        const savedText = sampleText();
        await app.open(GRAPH_PATH, savedText);
        await dragAcross(app, headerOf(app, MOVED_NODE));
        const editor = app.canvas.editor;
        await app.settle();
        expect(editor.dirty && platform.leaveConfirmations.join() === "confirm",
            `dragging ${MOVED_NODE} leaves ${GRAPH_PATH} with unsaved changes, and the editor asks its host to confirm leaving (${platform.leaveConfirmations.join()})`);

        const asked = await pressQuit(app);
        expect(asked && shownText(app, PROMPT_TITLE_NAME) === QUITTING.title && shownText(app, PROMPT_MESSAGE_NAME) === UNSAVED_CHANGES_PROMPT,
            `Ctrl+Q asks "${QUITTING.title}: ${UNSAVED_CHANGES_PROMPT}" instead of quitting`);
        expect(platform.quitCount === 0 && app.world.app?.quitting === false, "while the prompt shows, the app keeps running");
        expect(discardButtonOf(app) !== undefined, `the prompt offers ${QUITTING.choices.map(choice => choice.label).join(", ")} and Cancel`);

        await cancelPrompt(app);
        expect(modalCount(app) === 0 && platform.quitCount === 0 && app.world.app?.quitting === false && editor.dirty,
            "Cancel closes the prompt and the app keeps running with the graph still unsaved");

        platform.requestQuitFromHost();
        const hostAsked = await promptShown(app);
        expect(hostAsked && shownText(app, PROMPT_TITLE_NAME) === QUITTING.title && platform.quitRequestAnswers.join() === "asking",
            `closing the window asks the same ${QUITTING.title} prompt and answers the host that it is asking (${platform.quitRequestAnswers.join()})`);
        await cancelPrompt(app);
        expect(modalCount(app) === 0 && platform.quitRequestAnswers.join() === "asking,declined" && platform.quitCount === 0 && app.world.app?.quitting === false,
            `Cancel answers the host that the quit was declined, and the editor keeps running (${platform.quitRequestAnswers.join()})`);

        const askedAgain = await pressQuit(app);
        expect(askedAgain, "Ctrl+Q asks again");
        const discard = discardButtonOf(app);
        if (discard !== undefined) await app.click(discard);
        await app.settle();
        expect(platform.quitCount === 1, `${DISCARD_LABEL} quits the app`);
        expect(app.files.text(GRAPH_PATH) === savedText, `${DISCARD_LABEL} leaves ${GRAPH_PATH} on disk as it was`);
    } finally {
        app.dispose();
    }
}

async function main(): Promise<void> {
    try {
        await verifyQuitAsks();
    } catch (error) {
        expect(false, `editor app quit: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    }
    if (failures > 0) {
        console.error(`${failures} editor app quit failures`);
        process.exit(1);
    }
    log("editor app quit OK");
    process.exit(0);
}

void main();
