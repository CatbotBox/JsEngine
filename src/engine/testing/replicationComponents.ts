import {Component} from "../core";
import {componentSchema, structFields} from "../scene/componentSchemaBuilder";
import type {StructFieldType} from "../scene/fieldSchema";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {registerEngineComponentSchemas} from "../scene/engineComponentSchemas";
import type {Int} from "../scene/fieldTypeAliases";

export const AIM_ANGLE_STEP = 1 / 64;
export const PREFAB_BEACON_LEVEL = 1;

export class Beacon extends Component {
    public level: Int = PREFAB_BEACON_LEVEL;
    public glow = 0;
}

export class Aim extends Component {
    public static readonly isInputCommand = true;

    public angle = 0;
    public firing = false;
    public label = "";
}

export class PurseThing {
    public name = "";
    public count: Int = 0;
}

export class Purse extends Component {
    public static readonly isPrivate = true;

    public coins: Int = 0;
    public note = "";
    public things: PurseThing[] = [];
}

function purseThingType(): StructFieldType {
    return {kind: "struct", typeName: "PurseThing", fields: structFields<PurseThing>().string("name").integer("count").build(), create: () => new PurseThing()};
}

export function replicationRegistry(): ComponentSchemaRegistry {
    const registry = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(registry);
    registry.register(componentSchema(Beacon, "Beacon").integer("level").replicated().number("glow").build());
    registry.register(componentSchema(Aim, "Aim").number("angle").replicated({quantizeStep: AIM_ANGLE_STEP}).boolean("firing").replicated().string("label").build());
    registry.register(componentSchema(Purse, "Purse").integer("coins").string("note").list("things", purseThingType()).build());
    return registry;
}
