export interface AddressedPage {
    readonly location: Pick<Location, "href">;
    readonly history: Pick<History, "state" | "replaceState">;
}

const UNUSED_TITLE = "";

export function forgetQueryParameter({location, history}: AddressedPage, name: string): void {
    const address = new URL(location.href);
    if (!address.searchParams.has(name)) return;
    address.searchParams.delete(name);
    history.replaceState(history.state, UNUSED_TITLE, address.href);
}
