import {createHash, createHmac, randomBytes, timingSafeEqual} from "crypto";
import {LAUNCH_KEY_META_NAME} from "../../engine/project/launchKeyMetaName";
import {OWNER_KEY_HEADER} from "../project/sharingApi";

const KEY_BYTES = 32;
const BASE64_URL = "base64url";
const HASH = "sha256";
const HEX = "hex";
const HEAD_START = "<head>";
const PAGE_LOAD_METHOD = "GET";
const FETCH_MODE_HEADER = "sec-fetch-mode";
const FETCH_DESTINATION_HEADER = "sec-fetch-dest";
const FETCH_SITE_HEADER = "sec-fetch-site";
const NAVIGATION = "navigate";
const WHOLE_PAGE = "document";
const ASKED_BY_NO_PAGE = "none";
const NO_KEY = "";
const KEY_VALUE = /^[A-Za-z0-9_-]{43}$/;

function hashOf(text: string): Buffer {
    return createHash(HASH).update(text).digest();
}

export function newOwnerKeyValue(): string {
    return randomBytes(KEY_BYTES).toString(BASE64_URL);
}

export function isOwnerKeyValue(text: string): boolean {
    return KEY_VALUE.test(text);
}

export class OwnerKey {
    public constructor(public readonly value: string = newOwnerKeyValue()) {
    }

    public isIn(request: Request): boolean {
        return timingSafeEqual(hashOf(request.headers.get(OWNER_KEY_HEADER) ?? NO_KEY), hashOf(this.value));
    }

    public codeOf(text: string): string {
        return createHmac(HASH, this.value).update(text).digest(HEX);
    }
}

export function isOpenedByAddress(request: Request): boolean {
    const {method, headers} = request;
    return method === PAGE_LOAD_METHOD && headers.get(FETCH_MODE_HEADER) === NAVIGATION && headers.get(FETCH_DESTINATION_HEADER) === WHOLE_PAGE && headers.get(FETCH_SITE_HEADER) === ASKED_BY_NO_PAGE;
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
