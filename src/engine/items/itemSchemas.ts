import {ENGINE_COMPONENT_CATEGORIES} from "../scene/componentCategories";
import {componentSchema, resourceSchema, structFields} from "../scene/componentSchemaBuilder";
import type {ComponentCtor} from "../core/component";
import type {ComponentSchema, FieldSchema, FieldType, StructFieldType} from "../scene/fieldSchema";
import type {SchemaEntry} from "../scene/schemaEntries";
import {ItemContainer, ItemPlace, WornItems} from "./itemContainer";
import {ItemKind, ItemKinds, ItemNumber, ItemTexts} from "./itemKinds";
import {ItemStack} from "./itemStack";
import {ShownItem, ShownWornItems} from "./shownItem";

const AT_LEAST_ONE = {min: 1};
const NON_NEGATIVE = {min: 0};
const TEXT: FieldType = {kind: "string", nullable: false};

function itemNumberType(): StructFieldType {
    return {kind: "struct", typeName: "ItemNumber", fields: structFields<ItemNumber>().string("name").number("value").build(), create: () => new ItemNumber()};
}

function itemKindFields(): readonly FieldSchema[] {
    return structFields<ItemKind>().string("id").string("name").string("article").string("plural").spriteImage("picture").number("weight", NON_NEGATIVE)
        .integer("mostInPlace", AT_LEAST_ONE).integer("uses", NON_NEGATIVE).list("tags", TEXT).list("numbers", itemNumberType()).list("abilities", TEXT).build();
}

function itemStackType(): StructFieldType {
    return {kind: "struct", typeName: "ItemStack", fields: structFields<ItemStack>().string("kind").integer("tier", AT_LEAST_ONE).integer("quality", NON_NEGATIVE).integer("count", NON_NEGATIVE).integer("usesLeft", NON_NEGATIVE).string("id").string("maker").build(), create: () => new ItemStack()};
}

function itemTextFields(): readonly FieldSchema[] {
    return structFields<ItemTexts>().string("notHere").string("notEnough").string("fewerThere").string("noRoom").string("tooHeavy").string("doesNotFit").string("notAllowed").string("cannotDrop").string("tooManyOpen").build();
}

function itemPlaceType(): StructFieldType {
    return {kind: "struct", typeName: "ItemPlace", fields: structFields<ItemPlace>().string("name").list("accepts", TEXT).build(), create: () => new ItemPlace()};
}

function containerSchema<T extends ItemContainer>(ctor: ComponentCtor<T>, name: string): ComponentSchema<T> {
    return componentSchema<ItemContainer>(ctor, name).integer("size", AT_LEAST_ONE).list("accepts", TEXT).list("named", itemPlaceType()).number("mostWeight", NON_NEGATIVE).list("places", itemStackType())
        .category(ENGINE_COMPONENT_CATEGORIES.items).build() as ComponentSchema<T>;
}

export const ITEM_KINDS_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(ItemKinds, "ItemKinds").list("kinds", {kind: "struct", typeName: "ItemKind", fields: itemKindFields(), create: () => new ItemKind()})
        .struct("texts", itemTextFields(), {typeName: "ItemTexts", create: () => new ItemTexts()})
        .category(ENGINE_COMPONENT_CATEGORIES.items).build(),
};

export const ITEM_CONTAINER_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => containerSchema(ItemContainer, "ItemContainer"),
};

export const WORN_ITEMS_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => containerSchema(WornItems, "WornItems"),
};

export const SHOWN_WORN_ITEMS_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(ShownWornItems, "ShownWornItems").integer("place0").replicated().integer("place1").replicated().integer("place2").replicated().integer("place3").replicated()
        .integer("place4").replicated().integer("place5").replicated().integer("place6").replicated().integer("place7").replicated().category(ENGINE_COMPONENT_CATEGORIES.items).build(),
};

export const SHOWN_ITEM_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(ShownItem, "ShownItem").integer("kindIndex").replicated().integer("count").replicated().category(ENGINE_COMPONENT_CATEGORIES.items).build(),
};
