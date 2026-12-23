import {errorText} from "../../engine/debugging/errorText";
import type {BrowseResult} from "../project/projectServerApi";

export type FolderListing = (pathOrNone: string | undefined) => Promise<BrowseResult>;

export interface FolderSource {
    readonly systemDialogOrNone: (() => Promise<string | null>) | undefined;
    readonly listingOrNone: FolderListing | undefined;
}

export interface FolderRow {
    readonly label: string;
    readonly path: string;
}

type FolderChosen = (path: string) => void;

export const PARENT_FOLDER_LABEL = "..";
export const NO_FOLDER_SOURCE = "This editor cannot look through folders here; type the folder's path";

const FOLDER_MARK = "/";
const NO_ROWS: readonly FolderRow[] = [];

function rowsOf({parent, directories}: BrowseResult): readonly FolderRow[] {
    const folders = directories.map(({name, path}) => ({label: name + FOLDER_MARK, path}));
    return parent === null ? folders : [{label: PARENT_FOLDER_LABEL, path: parent}, ...folders];
}

export class FolderPicking {
    private _list: FolderListing | undefined;
    private _chosen: FolderChosen | undefined;
    private _listing: BrowseResult | undefined;
    private _rows: readonly FolderRow[] = NO_ROWS;
    private _problem: string | undefined;
    private _version = 0;
    private _asked = 0;

    public get listing(): BrowseResult | undefined {
        return this._listing;
    }

    public get rows(): readonly FolderRow[] {
        return this._rows;
    }

    public get problem(): string | undefined {
        return this._problem;
    }

    public get version(): number {
        return this._version;
    }

    public async begin(source: FolderSource | undefined, startPath: string, chosen: FolderChosen): Promise<string | undefined> {
        this.cancel();
        const asked = this._asked;
        if (source?.systemDialogOrNone !== undefined) {
            const path = await source.systemDialogOrNone();
            if (path !== null && asked === this._asked) chosen(path);
            return undefined;
        }
        if (source?.listingOrNone === undefined) return NO_FOLDER_SOURCE;
        this._list = source.listingOrNone;
        this._chosen = chosen;
        const typed = startPath.trim();
        if (typed.length > 0) await this.go(typed);
        if (this._listing === undefined && this._list !== undefined) await this.go(undefined);
        if (this._listing !== undefined) return undefined;
        const problem = this._problem;
        this.cancel();
        return problem;
    }

    public async go(path: string | undefined): Promise<void> {
        const list = this._list;
        if (list === undefined) return;
        const asked = ++this._asked;
        try {
            const listing = await list(path);
            if (asked !== this._asked) return;
            this._listing = listing;
            this._rows = rowsOf(listing);
            this._problem = undefined;
        } catch (error) {
            if (asked !== this._asked) return;
            this._problem = errorText(error);
        }
        this._version++;
    }

    public pathAt(rowOrNone: number | undefined): string | undefined {
        return (rowOrNone === undefined ? undefined : this._rows[rowOrNone]?.path) ?? this._listing?.path;
    }

    public choose(rowOrNone: number | undefined): void {
        const path = this.pathAt(rowOrNone), chosen = this._chosen;
        this.cancel();
        if (path !== undefined) chosen?.(path);
    }

    public cancel(): void {
        this._asked++;
        this._version++;
        this._list = undefined;
        this._chosen = undefined;
        this._listing = undefined;
        this._rows = NO_ROWS;
        this._problem = undefined;
    }
}
