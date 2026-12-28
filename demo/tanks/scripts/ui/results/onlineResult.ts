import {Component} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {leaderboardSettingsOf, leaderboardsOf, scoreResultOf} from "@jsengine/engine/leaderboards";
import type {LeaderboardKey, ScoreResult} from "@jsengine/engine/leaderboards";
import {NameMenuPhase, NameMenuWatch} from "@jsengine/engine/leaderboards/menu";
import {showUiNode, writeUiText} from "@jsengine/engine/ui";
import {TANKS_CATEGORY} from "../../components";
import {tanksProgressOf} from "../../progress/progress";
import {TanksMenuAction} from "../menu/menuComponents";
import type {TanksMenu} from "../menu/menuPage";

const NO_TEXT = "";
const NO_REVISION = -1;
const NO_RESULT: ScoreResult = {lineText: NO_TEXT, needsName: false};
const SENTENCE_BREAK = ". ";
const LINE_BREAK = ".\n";

export class TanksOnlineResultLine extends Component {
    public static readonly category = TANKS_CATEGORY;
}

export class OnlineResult {
    private readonly _nameMenu = new NameMenuWatch();
    private _shownRevision = NO_REVISION;
    private _shownBoard: LeaderboardKey | undefined;

    public constructor(private readonly _menu: TanksMenu) {
    }

    public reset(): void {
        this._shownRevision = NO_REVISION;
        this._shownBoard = undefined;
    }

    public nameMenuTakesInput(world: World): boolean {
        const phase = this._nameMenu.phaseIn(world);
        if (phase === NameMenuPhase.JustClosed && !this.resultOf(world).needsName) this._menu.focus(TanksMenuAction.Retry);
        return phase !== NameMenuPhase.Closed;
    }

    public follow(world: World): void {
        const revision = leaderboardsOf(world).revision, board = tanksProgressOf(world).runBoard;
        if (!this._menu.isSpawned || (revision === this._shownRevision && board === this._shownBoard)) return;
        this._shownRevision = revision;
        this._shownBoard = board;
        const {lineText, needsName} = this.resultOf(world), nameButton = this._menu.buttonOf(TanksMenuAction.EnterName);
        this._menu.write(TanksOnlineResultLine, lineText.replace(SENTENCE_BREAK, LINE_BREAK));
        this._menu.show(TanksOnlineResultLine, lineText !== NO_TEXT);
        writeUiText(world, nameButton, leaderboardSettingsOf(world).needsName);
        showUiNode(world, nameButton, needsName);
        if (!needsName && this._menu.focusedAction() === TanksMenuAction.EnterName) this._menu.focus(TanksMenuAction.Retry);
    }

    private resultOf(world: World): ScoreResult {
        const board = tanksProgressOf(world).runBoard;
        return board === undefined ? NO_RESULT : scoreResultOf(world, board);
    }
}
