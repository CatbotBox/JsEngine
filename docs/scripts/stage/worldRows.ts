import type {Component, Entity} from "@jsengine/engine/core";
import {WorldSpaceRenderBounds} from "@jsengine/engine/rendering";
import type {TextColor} from "@jsengine/engine/rendering";
import {categoryOf, DEFAULT_COMPONENT_CATEGORY} from "@jsengine/engine/scene";
import type {ComponentSchema} from "@jsengine/engine/scene";
import {UiRect} from "@jsengine/engine/ui";
import {StageAction} from "./components";
import {fieldTextOf} from "./fieldText";
import {entityGroupsOf} from "./worldLook";
import type {EntityGroup, LookedWorld, WorldLook} from "./worldLook";

export type WorldRowKind = "group" | "steps" | "component" | "field" | "note";

export interface WorldRow {
    readonly kind: WorldRowKind;
    readonly label: string;
    readonly value: string;
    readonly isChosen: boolean;
    readonly colour?: TextColor;
    readonly action?: StageAction;
    readonly subject?: string;
}

const MOST_GROUPS = 20;
const TIMES = "×";
const NOT_DRAWN = "Nothing of it is drawn";
const NO_FIELDS = "no fields";

function note(label: string): WorldRow {
    return {kind: "note", label, value: "", isChosen: false};
}

function isOfTheGame(schema: ComponentSchema): boolean {
    return categoryOf(schema) === DEFAULT_COMPONENT_CATEGORY;
}

function componentSchemasOf({world, registry}: LookedWorld, entity: Entity): readonly ComponentSchema[] {
    const held = registry.schemas.filter(({ctor}) => world.entityManager.hasComponent(entity, ctor));
    return [...held.filter(isOfTheGame), ...held.filter(schema => !isOfTheGame(schema))];
}

function componentRows(looked: LookedWorld, look: WorldLook, entity: Entity, schema: ComponentSchema): WorldRow[] {
    const {fields} = schema, isUnfolded = look.isComponentUnfolded(schema);
    const count = fields.length === 0 ? NO_FIELDS : isUnfolded ? "" : fields.length === 1 ? "1 field" : `${fields.length} fields`;
    const row: WorldRow = {kind: "component", label: schema.name, value: count, isChosen: false, action: fields.length === 0 ? undefined : StageAction.FoldComponent, subject: schema.name};
    if (!isUnfolded || fields.length === 0) return [row];
    const component = looked.world.entityManager.getComponent<Component>(entity, schema.ctor) as unknown as Readonly<Record<string, unknown>>;
    return [row, ...fields.map((field): WorldRow => {
        const {text, colour} = fieldTextOf(looked, field, component[field.key]);
        return {kind: "field", label: field.key, value: text, colour, isChosen: false};
    })];
}

function entityRows(looked: LookedWorld, look: WorldLook, {entities}: EntityGroup): WorldRow[] {
    const {entity} = look, {entityManager} = looked.world;
    const isDrawn = entityManager.hasComponent(entity, WorldSpaceRenderBounds) || entityManager.hasComponent(entity, UiRect);
    return [
        ...entities.length > 1 ? [{kind: "steps" as const, label: `${entities.indexOf(entity) + 1} of ${entities.length}`, value: "", isChosen: false}] : [],
        ...componentSchemasOf(looked, entity).flatMap(schema => componentRows(looked, look, entity, schema)),
        ...isDrawn ? [] : [note(NOT_DRAWN)],
    ];
}

export function worldRowsOf(looked: LookedWorld, look: WorldLook): readonly WorldRow[] {
    const groups = entityGroupsOf(looked);
    look.replaceMissing(groups);
    const biggest = groups.slice(0, MOST_GROUPS), chosen = groups.find(({name}) => name === look.group);
    const shown = chosen === undefined || biggest.includes(chosen) ? biggest : [...biggest, chosen], hidden = groups.length - shown.length;
    return [
        ...shown.flatMap((group): WorldRow[] => {
            const {name, entities} = group, isChosen = group === chosen;
            const row: WorldRow = {kind: "group", label: name, value: entities.length === 1 ? "" : TIMES + entities.length, isChosen, action: StageAction.ChooseGroup, subject: name};
            return isChosen ? [row, ...entityRows(looked, look, group)] : [row];
        }),
        ...hidden > 0 ? [note(`and ${hidden} more names`)] : [],
    ];
}
