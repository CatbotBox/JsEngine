import {ENGINE_COMPONENT_CATEGORIES} from "../scene/componentCategories";
import {resourceSchema, structFields} from "../scene/componentSchemaBuilder";
import type {IntegerFieldBuildOptions} from "../scene/componentSchemaBuilder";
import type {FieldSchema} from "../scene/fieldSchema";
import type {SchemaEntry} from "../scene/schemaEntries";
import {LeaderboardBest, LeaderboardDetail, LeaderboardGroup, LeaderboardPlayers, LeaderboardSettings} from "./leaderboardSettings";

export const LEADERBOARD_SETTINGS_TYPE_NAME = "LeaderboardSettings";

const NON_NEGATIVE: IntegerFieldBuildOptions = {min: 0};

function detailFields(): readonly FieldSchema[] {
    return structFields<LeaderboardDetail>().string("id").integer("max", NON_NEGATIVE).build();
}

function groupFields(): readonly FieldSchema[] {
    return structFields<LeaderboardGroup>().string("id").enum("players", {One: LeaderboardPlayers.One, Team: LeaderboardPlayers.Team})
        .enum("best", {Lowest: LeaderboardBest.Lowest, Highest: LeaderboardBest.Highest})
        .integer("min", NON_NEGATIVE).integer("max", NON_NEGATIVE)
        .list("details", {kind: "struct", typeName: "LeaderboardDetail", fields: detailFields(), create: () => new LeaderboardDetail()})
        .list("boards", {kind: "string", nullable: false}).build();
}

export const LEADERBOARD_SETTINGS_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(LeaderboardSettings, LEADERBOARD_SETTINGS_TYPE_NAME)
        .list("groups", {kind: "struct", typeName: "LeaderboardGroup", fields: groupFields(), create: () => new LeaderboardGroup()})
        .string("online").string("thisDevice").string("loading").string("noScores").string("unreachable").string("notSent")
        .string("place").string("bestPlace").string("outsideList").string("needsName").string("teamPlace").string("teamNeedsName")
        .string("playerName").string("noPlayerName").string("nameHeading").string("nameNote")
        .category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};
