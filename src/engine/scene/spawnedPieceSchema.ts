import {ENGINE_COMPONENT_CATEGORIES} from "./componentCategories";
import {componentSchema} from "./componentSchemaBuilder";
import type {SchemaEntry} from "./schemaEntries";
import {NamedPiece} from "./spawnedPiece";

export const NAMED_PIECE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(NamedPiece, "NamedPiece").string("name").category(ENGINE_COMPONENT_CATEGORIES.scene).build(),
};
