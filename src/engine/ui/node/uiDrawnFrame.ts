import type {UiDrawList, UiDrawPainter} from "./uiDrawList";

const NEVER_DRAWN = -1;

export class UiDrawnFrame {
    private _list: UiDrawList | undefined;
    private _listVersion = NEVER_DRAWN;
    private _drawsUi = false;
    private readonly _context: unknown[] = [];
    private readonly _painterCommands: number[] = [];
    private readonly _painterVersions: number[] = [];

    public drawsSame(list: UiDrawList | undefined, drawsUi: boolean, context: readonly unknown[]): boolean {
        if (list !== this._list || drawsUi !== this._drawsUi) return false;
        if (list === undefined || !drawsUi) return true;
        return list.version === this._listVersion && this.sameContext(context) && this.paintersDrawSame(list);
    }

    public drawsInSameContext(list: UiDrawList | undefined, drawsUi: boolean, context: readonly unknown[]): boolean {
        return list !== undefined && drawsUi && list === this._list && drawsUi === this._drawsUi && this.sameContext(context);
    }

    public remember(list: UiDrawList | undefined, drawsUi: boolean, context: readonly unknown[]): void {
        this._list = list;
        this._drawsUi = drawsUi;
        this._listVersion = list?.version ?? NEVER_DRAWN;
        this._context.length = 0;
        this._context.push(...context);
        this._painterCommands.length = 0;
        this._painterVersions.length = 0;
    }

    public rememberPainter(command: number, painterOrNone: UiDrawPainter | undefined): void {
        this._painterCommands.push(command);
        this._painterVersions.push(painterOrNone?.contentVersion?.() ?? NEVER_DRAWN);
    }

    private sameContext(context: readonly unknown[]): boolean {
        if (context.length !== this._context.length) return false;
        for (let index = 0; index < context.length; index++) {
            if (context[index] !== this._context[index]) return false;
        }
        return true;
    }

    private paintersDrawSame(list: UiDrawList): boolean {
        const commands = this._painterCommands, versions = this._painterVersions;
        for (let index = 0; index < commands.length; index++) {
            const version = list.painters[commands[index]]?.contentVersion?.();
            if (version === undefined || version !== versions[index]) return false;
        }
        return true;
    }
}
