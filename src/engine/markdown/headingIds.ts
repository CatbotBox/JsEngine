const NOT_IN_HEADING_ID = /[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu;

export class HeadingIds {
    private readonly _repeatsById = new Map<string, number>();

    public idOf(headingText: string): string {
        const plainId = headingText.toLowerCase().replace(NOT_IN_HEADING_ID, "").replaceAll(" ", "-");
        let id = plainId;
        let repeats = this._repeatsById.get(plainId) ?? 0;
        while (this._repeatsById.has(id)) id = `${plainId}-${++repeats}`;
        this._repeatsById.set(plainId, repeats);
        if (id !== plainId) this._repeatsById.set(id, 0);
        return id;
    }
}
