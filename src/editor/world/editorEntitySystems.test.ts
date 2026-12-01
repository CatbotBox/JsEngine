import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {Component, System} from "../../engine/core";
import type {Entity, World} from "../../engine/core";
import {LocalPosition} from "../../engine/translation/localPosition";
import type {EditorEntitySystem} from "../editorProtocol";
import {ask, disposeEditorWorlds, editorWorld, failureOf, framesPass} from "./service/editorServiceTestHarness";
import type {Harnessed} from "./service/editorServiceTestHarness";

const MISSING_ENTITY = 999_999 as Entity;

class Health extends Component {
    public hp = 1;
}

class Frozen extends Component {
}

class HealSystem extends System {
    private readonly patients = this.createEntityQuery([LocalPosition], [Frozen]);

    public onUpdate(): void {
        this.patients.stream({read: {position: LocalPosition}, write: {health: Health}}).forEach(() => undefined);
    }
}

interface Ward {
    readonly harnessed: Harnessed;
    readonly patient: Entity;
    readonly iced: Entity;
}

afterEach(disposeEditorWorlds);

function ward(): Ward {
    let patient = 0 as Entity, iced = 0 as Entity;
    const harnessed = editorWorld((world: World) => {
        world.getOrCreateSystem(HealSystem);
        patient = world.entityManager.createEntity("patient", [new LocalPosition(), new Health()]);
        iced = world.entityManager.createEntity("iced", [new LocalPosition(), new Health(), new Frozen()]);
    }, {gameplaySystems: [HealSystem]});
    return {harnessed, patient, iced};
}

async function healSystemFor(harnessed: Harnessed, entity: Entity): Promise<EditorEntitySystem | undefined> {
    const {systems} = await ask(harnessed, {op: "getEntitySystems", entity});
    return systems.find(system => system.name === "HealSystem");
}

describe("getEntitySystems", () => {
    test("lists a gameplay system paused while editing, with its required components only", async () => {
        const {harnessed, patient} = ward();

        expect(await healSystemFor(harnessed, patient)).toEqual({
            name: "HealSystem",
            groupPath: ["SimulationSystemGroup"],
            enabled: true,
            running: false,
            suspendedWhileEditing: true,
            accessRecorded: false,
            components: [{typeName: "LocalPosition", access: "required"}],
        });
    });

    test("reports read and write access once the system has run in play", async () => {
        const {harnessed, patient} = ward();
        await ask(harnessed, {op: "setMode", mode: "play"});
        expect(await framesPass(harnessed)).toBe(true);

        const heal = await healSystemFor(harnessed, patient);

        expect(heal?.running).toBe(true);
        expect(heal?.suspendedWhileEditing).toBe(false);
        expect(heal?.accessRecorded).toBe(true);
        expect(heal?.components).toEqual([{typeName: "LocalPosition", access: "read"}, {typeName: "Health", access: "write"}]);
    });

    test("leaves out systems whose queries exclude the entity", async () => {
        const {harnessed, iced} = ward();

        expect(await healSystemFor(harnessed, iced)).toBeUndefined();
    });

    test("rejects an entity that is not in the world", async () => {
        const {harnessed} = ward();

        expect(await failureOf(ask(harnessed, {op: "getEntitySystems", entity: MISSING_ENTITY})))
            .toBe(`Editor request "getEntitySystems" failed: No entity ${MISSING_ENTITY} in this world`);
    });
});
