import {createHash, randomBytes, timingSafeEqual} from "crypto";
import {LAUNCH_KEY_META_NAME} from "../../engine/project/launchKey";
import {OWNER_KEY_HEADER} from "../project/sharingApi";

const KEY_BYTES = 32;
const BASE64_URL = "base64url";
const COMPARED_HASH = "sha256";
const HEAD_START = "<head>";
const PAGE_LOAD_METHOD = "GET";
const FETCH_MODE_HEADER = "sec-fetch-mode";
const FETCH_DESTINATION_HEADER = "sec-fetch-dest";
const NAVIGATION = "navigate";
const WHOLE_PAGE = "document";
const NO_KEY = "";

function hashOf(text: string): Buffer {
    return createHash(COMPARED_HASH).update(text).digest();
}

export class OwnerKey {
    public readonly value = randomBytes(KEY_BYTES).toString(BASE64_URL);

    public isIn(request: Request): boolean {
        return timingSafeEqual(hashOf(request.headers.get(OWNER_KEY_HEADER) ?? NO_KEY), hashOf(this.value));
    }
}

export function loadsWholePage(request: Request): boolean {
    return request.method === PAGE_LOAD_METHOD && request.headers.get(FETCH_MODE_HEADER) === NAVIGATION && request.headers.get(FETCH_DESTINATION_HEADER) === WHOLE_PAGE;
}

export async function pageWithOwnerKey(page: Response, key: OwnerKey): Promise<Response> {
    const html = (await page.text()).replace(HEAD_START, `${HEAD_START}\n    <meta name="${LAUNCH_KEY_META_NAME}" content="${key.value}">`);
    const headers = new Headers(page.headers);
    headers.set("Cache-Control", "no-store");
    return new Response(html, {status: page.status, headers});
}

export function ownerKeyScript(key: OwnerKey): string {
    return `(() => {
    const meta = document.createElement("meta");
    meta.name = ${JSON.stringify(LAUNCH_KEY_META_NAME)};
    meta.content = ${JSON.stringify(key.value)};
    document.head.append(meta);
})()`;
}
