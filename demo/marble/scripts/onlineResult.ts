import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {leaderboardSettingsOf, leaderboardsOf, scoreLineText, ScoreSendState} from "@jsengine/engine/leaderboards";
import type {LeaderboardKey} from "@jsengine/engine/leaderboards";
import {showUiNode, writeUiText} from "@jsengine/engine/ui";
import type {GameMenu} from "@jsengine/engine/ui/gameMenu";
import {MarbleMenuAction} from "./menuComponents";
import type {MarbleMenuButton} from "./menuComponents";

const NO_TEXT = "";
const NO_REVISION = -1;

export class OnlineResult {
    private _line: Entity = NULL_ENTITY;
    private _shownRevision = NO_REVISION;

    public constructor(private readonly _menu: GameMenu<MarbleMenuButton>) {
    }

    public reveal(world: World, line: Entity, keyOrNone: LeaderboardKey | undefined): void {
        this._line = line;
        this._shownRevision = NO_REVISION;
        this.follow(world, keyOrNone);
    }

    public follow(world: World, keyOrNone: LeaderboardKey | undefined): void {
        const revision = leaderboardsOf(world).revision;
        if (keyOrNone === undefined || revision === this._shownRevision) return;
        this._shownRevision = revision;
        const needsName = this.needsName(world, keyOrNone), text = needsName ? NO_TEXT : scoreLineText(world, keyOrNone);
        const nameButton = this._menu.buttonOf(MarbleMenuAction.EnterName);
        writeUiText(world, this._line, text);
        showUiNode(world, this._line, text !== NO_TEXT);
        writeUiText(world, nameButton, leaderboardSettingsOf(world).needsName);
        showUiNode(world, nameButton, needsName);
    }

    public needsName(world: World, keyOrNone: LeaderboardKey | undefined): boolean {
        const leaderboards = leaderboardsOf(world);
        return keyOrNone !== undefined && leaderboards.offered && leaderboards.sentScoreOf(keyOrNone)?.state === ScoreSendState.NeedsName;
    }
}
