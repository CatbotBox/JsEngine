import {OFFERED, SEAT} from "../../src/engine/coop/quickPlay/matchTestRig";
import type {DebugWorld, Entity} from "../../src/engine/core";
import {leaderboardsOf} from "../../src/engine/leaderboards";
import type {ScoreSubmission} from "../../src/engine/leaderboards";
import {json, pageOf, row, ScriptedSite} from "../../src/engine/leaderboards/leaderboardTestRig";
import type {Reply} from "../../src/engine/leaderboards/leaderboardTestRig";
import type {PlatformSite} from "../../src/engine/platform/platform";
import {NOT_IN_TREE, UiText, UiTreeIndex} from "../../src/engine/ui";

const FIRST_PLACE = 1;
const LAST = -1;
const ONE_PLAYER = 1;
const NO_TEXT = "";

export const PLAYER_NAME = "Mia";

const MATCHES_FOLDER = "/matches";
const POST = "POST";

export class SiteWithMatches implements PlatformSite {
    public offer: Reply = OFFERED;
    public seat: Reply = json(SEAT);

    public constructor(public readonly scores: ScriptedSite) {
    }

    public get folderUrl(): string {
        return this.scores.folderUrl;
    }

    public readonly request = async (url: string, init: RequestInit = {}): Promise<Response> => {
        if (!url.includes(MATCHES_FOLDER)) return this.scores.request(url, init);
        return init.method === POST ? this.seat() : this.offer();
    };
}

export function siteThatKeepsScores(): ScriptedSite {
    const site = new ScriptedSite();
    site.post = () => {
        const {name, score, details} = site.posts.at(LAST) as ScoreSubmission, own = row(FIRST_PLACE, name, score, details);
        return json(pageOf(ONE_PLAYER, [own], own))();
    };
    return site;
}

export async function takePlayerName(world: DebugWorld, name: string = PLAYER_NAME): Promise<void> {
    await leaderboardsOf(world).settled();
    leaderboardsOf(world).rename(name);
    await leaderboardsOf(world).settled();
}

export function shownEntities(world: DebugWorld, name: string): readonly Entity[] {
    return world.resources.get(UiTreeIndex).entities.filter(entity => world.entityManager.nameOf(entity) === name);
}

export function shownTexts(world: DebugWorld, name: string): readonly string[] {
    return shownEntities(world, name).map(entity => world.entityManager.getComponent<UiText>(entity, UiText)?.text ?? NO_TEXT);
}

export function isInUiTree(world: DebugWorld, entity: Entity): boolean {
    return world.resources.get(UiTreeIndex).indexOf(entity) !== NOT_IN_TREE;
}
