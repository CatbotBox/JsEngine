import {ENGINE_COMPONENT_CATEGORIES} from "../scene/componentCategories";
import {resourceSchema} from "../scene/componentSchemaBuilder";
import type {IntegerFieldBuildOptions} from "../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../scene/schemaEntries";
import {PlayerSettings} from "./playerSettings";

const NON_NEGATIVE: IntegerFieldBuildOptions = {min: 0};
const AT_LEAST_ONE: IntegerFieldBuildOptions = {min: 1};

export const PLAYER_SETTINGS_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(PlayerSettings, "PlayerSettings").number("rejoinSeconds", NON_NEGATIVE).integer("mostRejoinTries", NON_NEGATIVE)
        .number("moveCodeMinutes", NON_NEGATIVE).integer("moveCodesEachPlayer", AT_LEAST_ONE)
        .integer("moveTriesEachAddress", AT_LEAST_ONE).integer("moveTriesInTotal", AT_LEAST_ONE)
        .integer("newPlayersEachAddress", AT_LEAST_ONE).integer("newPlayersInTotal", AT_LEAST_ONE)
        .category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};
