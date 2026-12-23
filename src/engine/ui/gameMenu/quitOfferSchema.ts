import {ENGINE_COMPONENT_CATEGORIES} from "../../scene/componentCategories";
import {componentSchema} from "../../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../../scene/schemaEntries";
import {QuitOffer} from "./quitOffer";

export const QUIT_OFFER_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(QuitOffer, "QuitOffer").boolean("shownWhereOffered").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};
