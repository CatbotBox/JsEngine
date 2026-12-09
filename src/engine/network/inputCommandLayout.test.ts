import {describe, expect, test} from "../testing/harness";
import {Component} from "../core";
import {ComponentType} from "../core/componentType";
import {inputMapOf} from "../input/inputMapDefinitions";
import {Key} from "../input/key";
import {componentSchema} from "../scene/componentSchemaBuilder";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {registerEngineComponentSchemas} from "../scene/engineComponentSchemas";
import type {Int} from "../scene/fieldTypeAliases";
import {fnv1a32} from "./fnv1a32";
import {isInputCommandSchema} from "./inputCommand";
import {FIRST_COMPONENT_COMMAND_INDEX, InputCommandLayout, InputCommandLayoutCache, inputCommandLayoutOf} from "./inputCommandLayout";
import {replicationLayoutOf} from "./replicationLayout";

const STEER_STEP = 0.25;
const ACTIONS = {up: {keys: [Key.W]}, fire: {keys: [Key.Space]}};
const OTHER_ACTIONS = {up: {keys: [Key.W]}, boost: {keys: [Key.B]}};
const REBOUND_ACTIONS = {up: {keys: [Key.Up]}, fire: {keys: [Key.Enter]}};
const NO_ACTIONS = 0;

class Steer extends Component {
    public static readonly isInputCommand = true;

    public turn = 0;
    public brake = false;
    public note = "";
}

class Wave extends Component {
    public static readonly isInputCommand = true;

    public count: Int = 0;
}

class Silent extends Component {
    public static readonly isInputCommand = true;

    public turn = 0;
}

class Health extends Component {
    public hitPoints: Int = 0;
}

function registryWith(...builds: ((registry: ComponentSchemaRegistry) => void)[]): ComponentSchemaRegistry {
    const registry = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(registry);
    for (const build of builds) build(registry);
    return registry;
}

function withSteer(registry: ComponentSchemaRegistry): void {
    registry.register(componentSchema(Steer, "Steer").number("turn").replicated({quantizeStep: STEER_STEP}).boolean("brake").replicated().string("note").build());
}

function withWave(registry: ComponentSchemaRegistry): void {
    registry.register(componentSchema(Wave, "Wave").integer("count").replicated().build());
}

function withHealth(registry: ComponentSchemaRegistry): void {
    registry.register(componentSchema(Health, "Health").integer("hitPoints").replicated().build());
}

describe("InputCommandLayout", () => {
    test("input-command components leave the snapshot layout and form the input command layout after ActionInput", () => {
        const registry = registryWith(withSteer, withWave, withHealth);
        expect(registry.schemas.filter(isInputCommandSchema).map(schema => schema.name)).toEqual(["Steer", "Wave"]);
        expect(replicationLayoutOf(registry).components.map(component => component.schema.name)).toEqual(["GhostOwner", "GhostTeleport", "Health", "LocalPosition", "LocalRotation", "LocalScale"]);
        const layout = inputCommandLayoutOf(registry, inputMapOf(ACTIONS));
        expect(layout.components.map(component => component.schema.name)).toEqual(["Steer", "Wave"]);
        expect(layout.commandKindCount).toBe(FIRST_COMPONENT_COMMAND_INDEX + 2);
        expect(layout.componentOf(ComponentType.of(Wave))?.index).toBe(1);
        expect(layout.actionNames).toEqual(["up", "fire"]);
        expect(layout.canonicalText).toBe('ActionInput(["up","fire"])|Steer(turn:number@0.25;brake:boolean)|Wave(count:integer)');
        expect(layout.hash).toBe(fnv1a32(new TextEncoder().encode(layout.canonicalText)));
    });

    test("without input-command components or an InputMap the layout carries only an empty ActionInput", () => {
        const layout = inputCommandLayoutOf(undefined, undefined);
        expect([layout.actionCount, layout.commandKindCount, layout.canonicalText]).toEqual([NO_ACTIONS, FIRST_COMPONENT_COMMAND_INDEX, "ActionInput([])|"]);
        expect(inputCommandLayoutOf(registryWith(), undefined).hash).toBe(layout.hash);
    });

    test("the hash follows the action names and the input-command schemas", () => {
        const registry = registryWith(withSteer);
        const hash = inputCommandLayoutOf(registry, inputMapOf(ACTIONS)).hash;
        expect(inputCommandLayoutOf(registry, inputMapOf(REBOUND_ACTIONS)).hash).toBe(hash);
        expect(inputCommandLayoutOf(registry, inputMapOf(OTHER_ACTIONS)).hash).not.toBe(hash);
        expect(inputCommandLayoutOf(registryWith(withSteer, withWave), inputMapOf(ACTIONS)).hash).not.toBe(hash);
    });

    test("an input-command component must mark a replicable field and must not interpolate", () => {
        const silent = componentSchema(Silent, "Silent").number("turn").build();
        expect(() => new InputCommandLayout([silent], [])).toThrow('Input command "Silent" marks no field .replicated(), so it would send nothing');
        const interpolated = componentSchema(Silent, "Silent").number("turn").replicated({interpolate: true}).build();
        expect(() => new InputCommandLayout([interpolated], [])).toThrow('Input command "Silent": field "turn" sets interpolate, but input commands are applied tick by tick and never interpolated');
        const text = componentSchema(Steer, "Steer").string("note").replicated().build();
        expect(() => new InputCommandLayout([text], [])).toThrow('Component schema "Steer": field "note" of kind "string" cannot be replicated');
    });

    test("the cache keeps its layout while the registry and the action names stay the same, even when the map's actions are rebound", () => {
        const cache = new InputCommandLayoutCache();
        const registry = registryWith(withSteer);
        const map = inputMapOf(ACTIONS);
        const layout = cache.layoutFor(registry, map);
        expect(cache.layoutFor(registry, map)).toBe(layout);
        map.actions = inputMapOf(REBOUND_ACTIONS).actions;
        expect(cache.layoutFor(registry, map)).toBe(layout);
        const renamed = cache.layoutFor(registry, inputMapOf(OTHER_ACTIONS));
        expect(renamed).not.toBe(layout);
        expect(renamed.actionNames).toEqual(["up", "boost"]);
        withWave(registry);
        expect(cache.layoutFor(registry, inputMapOf(OTHER_ACTIONS)).components.length).toBe(2);
    });
});
