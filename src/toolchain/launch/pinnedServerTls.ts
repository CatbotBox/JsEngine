import {X509Certificate} from "crypto";
import {isIP} from "net";
import {connect} from "tls";
import {derFingerprint, sameFingerprint} from "../../editor/desktop";

export interface PresentedCertificate {
    readonly fingerprint256: string;
}

export interface PinnedTls {
    readonly ca: string;
    readonly checkServerIdentity: (hostname: string, certificate: PresentedCertificate) => Error | undefined;
}

export const PIN_CHECK_TIMEOUT_MS = 10_000;

const HTTPS_DEFAULT_PORT = 443;
const IPV6_BRACKETS = /^\[|\]$/g;
const NOT_AN_IP = 0;
const DETAILED_CERTIFICATE = true;
const SECURE_CONNECT_EVENT = "secureConnect";
const ERROR_EVENT = "error";
const TIMEOUT_EVENT = "timeout";

function presentedCertificateDer(hostname: string, port: number): Promise<Uint8Array> {
    return new Promise((resolve, reject) => {
        const socket = connect({host: hostname, port, rejectUnauthorized: false, ...(isIP(hostname) === NOT_AN_IP ? {servername: hostname} : {})});
        socket.setTimeout(PIN_CHECK_TIMEOUT_MS);
        socket.once(SECURE_CONNECT_EVENT, () => {
            const raw = socket.getPeerCertificate(DETAILED_CERTIFICATE).raw as Uint8Array | undefined;
            socket.end();
            if (raw === undefined || raw.length === 0) reject(new Error("the server presented no TLS certificate"));
            else resolve(raw);
        });
        socket.once(TIMEOUT_EVENT, () => socket.destroy(new Error(`no TLS handshake within ${PIN_CHECK_TIMEOUT_MS} ms`)));
        socket.once(ERROR_EVENT, reject);
    });
}

export function pinnedTlsOf(certificateDer: Uint8Array, fingerprint: string): PinnedTls {
    const seen = derFingerprint(certificateDer);
    if (!sameFingerprint(seen, fingerprint)) {
        throw new Error(`its certificate's SHA-256 fingerprint is ${seen}, not the --fingerprint ${fingerprint}; compare it with the one the sharing editor printed`);
    }
    return {
        ca: new X509Certificate(certificateDer).toString(),
        checkServerIdentity: (_hostname, certificate) => sameFingerprint(certificate.fingerprint256, fingerprint) ? undefined : new Error(`the server's certificate changed; it no longer matches --fingerprint ${fingerprint}`),
    };
}

export async function pinnedServerTls(origin: string, fingerprint: string): Promise<PinnedTls> {
    const url = new URL(origin);
    const hostname = url.hostname.replace(IPV6_BRACKETS, "");
    const port = url.port.length === 0 ? HTTPS_DEFAULT_PORT : Number(url.port);
    return pinnedTlsOf(await presentedCertificateDer(hostname, port), fingerprint);
}
