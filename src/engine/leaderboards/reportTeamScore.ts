import type {World} from "../core/world";
import {declaredBoardOf, requireDeclaredDetails, requireTeamBoard} from "./declaredBoard";
import {leaderboardSettingsOf} from "./leaderboardSettings";
import type {LeaderboardKey} from "./leaderboardSettings";
import {scoreAmountsFrom} from "./onlineProtocol";
import type {ScoreDetails} from "./onlineProtocol";

export function reportTeamScore(world: World, {group, board}: LeaderboardKey, score: number, details: ScoreDetails): void {
    const {matchHost} = world.platform;
    if (matchHost === undefined) return;
    const declared = declaredBoardOf(leaderboardSettingsOf(world), {group, board});
    requireTeamBoard(declared);
    requireDeclaredDetails(declared, details);
    const amounts = scoreAmountsFrom({score, details}, declared.group);
    if (amounts !== undefined) matchHost.reportTeamScore({group, board, score: amounts.score, details: {...amounts.details}});
}
