import {ENGINE_COMPONENT_CATEGORIES} from "../scene/componentCategories";
import {componentSchema, resourceSchema, structFields} from "../scene/componentSchemaBuilder";
import type {FieldSchema, StructFieldType} from "../scene/fieldSchema";
import type {SchemaEntry} from "../scene/schemaEntries";
import {TileArea} from "./tileArea";
import {TileCollider} from "./tileCollider";
import {TileMap} from "./tileMap";
import {TileKind, TileNumber, TileSet} from "./tileSet";

const TILE_SET_TYPE_NAME = "TileSet";
const AT_LEAST_ONE = {min: 1};
const NON_NEGATIVE = {min: 0};
const WALK_COST = {min: 1, max: 100};

function tileNumberType(): StructFieldType {
    return {kind: "struct", typeName: "TileNumber", fields: structFields<TileNumber>().string("name").number("value").build(), create: () => new TileNumber()};
}

function tileKindFields(): readonly FieldSchema[] {
    return structFields<TileKind>().string("letter").string("name").integer("cell", NON_NEGATIVE).integer("frames", AT_LEAST_ONE).number("frameMs", AT_LEAST_ONE)
        .boolean("edges").boolean("solid").integer("walkCost", WALK_COST).string("clearsTo").list("numbers", tileNumberType()).build();
}

export const TILE_SET_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(TileSet, TILE_SET_TYPE_NAME).spriteImage("image").integer("tileWidthPx", AT_LEAST_ONE).integer("tileHeightPx", AT_LEAST_ONE)
        .list("tiles", {kind: "struct", typeName: "TileKind", fields: tileKindFields(), create: () => new TileKind()})
        .category(ENGINE_COMPONENT_CATEGORIES.rendering2d).build(),
};

export const TILE_MAP_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(TileMap, "TileMap").dataAsset("tileSet", TileSet, TILE_SET_TYPE_NAME).list("areas", {kind: "struct", typeName: "TileArea", fields: structFields<TileArea>().integer("column").integer("row").textLines("rows").build(), create: () => new TileArea()}).category(ENGINE_COMPONENT_CATEGORIES.rendering2d).build(),
};

export const TILE_COLLIDER_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(TileCollider, "TileCollider").category(ENGINE_COMPONENT_CATEGORIES.physics).build(),
};
