import { X509Certificate, createHash, createVerify, generateKeyPair, verify } from "node:crypto";
import { promisify } from "node:util";
import forge from "node-forge";
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFStream, PDFString, StandardFonts, decodePDFRawStream } from "pdf-lib";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
// src/shared/pdfDate.ts
/** A PDF date such as D:20261030032006+05'30' (the form a signature's /M entry has), or null. */
function parsePdfDate(text) {
	const match = /^D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?(?:(Z)|([+-])(\d{2})'?(\d{2})?'?)?/.exec(text.trim());
	if (!match) return null;
	const [, year, month = "01", day = "01", hour = "00", minute = "00", second = "00", zulu, sign, offsetHours = "00", offsetMinutes = "00"] = match;
	const utc = Date.UTC(+year, +month - 1, +day, +hour, +minute, +second);
	const offset = zulu || !sign ? 0 : (sign === "-" ? -1 : 1) * (+offsetHours * 60 + +offsetMinutes) * 6e4;
	const date = new Date(utc - offset);
	return Number.isNaN(date.getTime()) ? null : date;
}
// src/main/trust/der.ts
var ASN1$1 = forge.asn1;
var children = (node) => Array.isArray(node.value) ? node.value : [];
var oidOf = (node) => ASN1$1.derToOid(node.value);
var bin$1 = (text) => Buffer.from(text, "binary");
var derOf$1 = (node) => bin$1(ASN1$1.toDer(node).getBytes());
function parse(der) {
	return ASN1$1.fromDer(forge.util.createBuffer(der.toString("binary")), {
		strict: false,
		parseAllBytes: false
	});
}
var OID = {
	crlDistributionPoints: "2.5.29.31",
	deltaCrlIndicator: "2.5.29.27",
	reasonCode: "2.5.29.21",
	revocationInfoArchival: "1.2.840.113583.1.1.8"
};
/** The raw issuer and subject names, the serial number and the extension values of a certificate. */
function certificateParts(der) {
	const tbs = children(parse(der))[0];
	const fields = children(tbs);
	let at = 0;
	if (fields[at].tagClass === ASN1$1.Class.CONTEXT_SPECIFIC && fields[at].type === 0) at++;
	const serial = forge.util.bytesToHex(fields[at++].value).replace(/^0+(?=.)/, "");
	at++;
	const issuer = derOf$1(fields[at++]);
	at++;
	const subject = derOf$1(fields[at++]);
	const extensions = /* @__PURE__ */ new Map();
	const list = fields.find((field) => field.tagClass === ASN1$1.Class.CONTEXT_SPECIFIC && field.type === 3);
	for (const extension of children(list ? children(list)[0] : { value: [] })) {
		const parts = children(extension);
		extensions.set(oidOf(parts[0]), bin$1(parts[parts.length - 1].value));
	}
	return {
		issuer,
		subject,
		serial,
		extensions
	};
}
/** http(s) addresses of the CRL distribution points in a certificate. */
function crlAddresses(parts) {
	const extension = parts.extensions.get(OID.crlDistributionPoints);
	if (!extension) return [];
	const found = [];
	const walk = (node) => {
		if (node.tagClass === ASN1$1.Class.CONTEXT_SPECIFIC && node.type === 6 && typeof node.value === "string") {
			if (/^https?:\/\//i.test(node.value)) found.push(node.value);
			return;
		}
		children(node).forEach(walk);
	};
	walk(parse(extension));
	return found;
}
/** DER certificates found in a CMS SignedData (a .p7b/.p7c file, or a signature). */
function certificatesFromCms(der) {
	const signedData = children(children(parse(der))[1])[0];
	const set = children(signedData).find((part) => part.tagClass === ASN1$1.Class.CONTEXT_SPECIFIC && part.type === 0);
	return set ? children(set).filter((node) => node.type === ASN1$1.Type.SEQUENCE).map(derOf$1) : [];
}
/** CRLs carried in a CMS SignedData (`crls [1]`). */
function crlsFromCms(signedData) {
	const set = children(signedData).find((part) => part.tagClass === ASN1$1.Class.CONTEXT_SPECIFIC && part.type === 1);
	return set ? children(set).filter((node) => node.type === ASN1$1.Type.SEQUENCE).map(derOf$1) : [];
}
/** The CRLs inside an adbe-revocationInfoArchival attribute value (Adobe's way of embedding revocation data in a signature). */
function crlsFromArchival(value) {
	const crls = children(value).find((part) => part.tagClass === ASN1$1.Class.CONTEXT_SPECIFIC && part.type === 0);
	return crls ? children(children(crls)[0] ?? { value: [] }).map(derOf$1) : [];
}
function certificatesFromPem(text) {
	const found = [];
	for (const match of text.matchAll(/-----BEGIN (?:X509 |TRUSTED )?CERTIFICATE-----([\s\S]*?)-----END (?:X509 |TRUSTED )?CERTIFICATE-----/g)) found.push(Buffer.from(match[1].replace(/\s+/g, ""), "base64"));
	return found;
}
var SIGNATURE_HASH = {
	"1.2.840.113549.1.1.5": "sha1",
	"1.2.840.113549.1.1.14": "sha224",
	"1.2.840.113549.1.1.11": "sha256",
	"1.2.840.113549.1.1.12": "sha384",
	"1.2.840.113549.1.1.13": "sha512",
	"1.2.840.10045.4.1": "sha1",
	"1.2.840.10045.4.3.1": "sha224",
	"1.2.840.10045.4.3.2": "sha256",
	"1.2.840.10045.4.3.3": "sha384",
	"1.2.840.10045.4.3.4": "sha512"
};
/** Checks a signature made with RSA (PKCS#1 v1.5) or ECDSA; throws for anything else (RSA-PSS, EdDSA are not handled). */
function verifyRaw(hash, key, data, signature) {
	if (key.asymmetricKeyType === "rsa") return createVerify(hash).update(data).verify(key, signature);
	if (key.asymmetricKeyType === "ec") return verify(hash, data, {
		key,
		dsaEncoding: "der"
	}, signature);
	throw new Error(`This signature uses a ${key.asymmetricKeyType ?? "unknown"} key, which Folio doesn’t support yet.`);
}
function hashForSignatureAlgorithm(oid) {
	const hash = SIGNATURE_HASH[oid];
	if (!hash) throw new Error(`This signature uses an algorithm Folio doesn’t support yet (${oid}).`);
	return hash;
}
var asTime = (node) => node.type === ASN1$1.Type.UTCTIME ? ASN1$1.utcTimeToDate(node.value) : ASN1$1.generalizedTimeToDate(node.value);
var isTime = (node) => node.tagClass === ASN1$1.Class.UNIVERSAL && (node.type === ASN1$1.Type.UTCTIME || node.type === ASN1$1.Type.GENERALIZEDTIME);
function parseCrl(der) {
	const list = children(parse(der));
	const tbs = list[0];
	const fields = children(tbs);
	let at = 0;
	if (fields[at].type === ASN1$1.Type.INTEGER) at++;
	at++;
	const issuer = derOf$1(fields[at++]);
	const thisUpdate = asTime(fields[at++]);
	const nextUpdate = fields[at] && isTime(fields[at]) ? asTime(fields[at++]) : null;
	const revoked = /* @__PURE__ */ new Map();
	let delta = false;
	if (fields[at] && fields[at].tagClass === ASN1$1.Class.UNIVERSAL && fields[at].type === ASN1$1.Type.SEQUENCE) for (const entry of children(fields[at++])) {
		const parts = children(entry);
		let reason = null;
		const extensions = parts[2] ? children(parts[2]) : [];
		for (const extension of extensions) {
			const items = children(extension);
			if (oidOf(items[0]) === OID.reasonCode) reason = parse(bin$1(items[items.length - 1].value)).value.charCodeAt(0);
		}
		revoked.set(forge.util.bytesToHex(parts[0].value).replace(/^0+(?=.)/, ""), {
			at: asTime(parts[1]),
			reason
		});
	}
	const extensionList = fields[at];
	if (extensionList && extensionList.tagClass === ASN1$1.Class.CONTEXT_SPECIFIC) {
		for (const extension of children(children(extensionList)[0])) if (oidOf(children(extension)[0]) === OID.deltaCrlIndicator) delta = true;
	}
	const signatureValue = list[2];
	const contents = signatureValue.bitStringContents ?? signatureValue.value;
	return {
		tbs: derOf$1(tbs),
		issuer,
		signatureAlgorithm: oidOf(children(list[1])[0]),
		signature: bin$1(contents.slice(1)),
		thisUpdate,
		nextUpdate,
		revoked,
		delta
	};
}
// src/main/trust/acrobat.ts
var TRUST_FOR_SIGNATURES = 2;
/** Reads a PDF literal string starting at text[at] === '('. Returns the bytes and the index after the closing parenthesis. */
function literal$1(text, at) {
	const out = [];
	let depth = 1;
	let i = at + 1;
	while (i < text.length) {
		const code = text.charCodeAt(i);
		if (code === 92) {
			const next = text[i + 1];
			i += 2;
			if (next === "n") out.push(10);
			else if (next === "r") out.push(13);
			else if (next === "t") out.push(9);
			else if (next === "b") out.push(8);
			else if (next === "f") out.push(12);
			else if (next >= "0" && next <= "7") {
				let octal = next;
				if (text[i] >= "0" && text[i] <= "7") octal += text[i++];
				if (text[i] >= "0" && text[i] <= "7") octal += text[i++];
				out.push(parseInt(octal, 8) & 255);
			} else if (next === "\r") {
				if (text[i] === "\n") i++;
			} else if (next !== "\n") out.push(next.charCodeAt(0));
			continue;
		}
		if (code === 40) depth++;
		else if (code === 41 && --depth === 0) return {
			bytes: Buffer.from(out),
			end: i + 1
		};
		out.push(code);
		i++;
	}
	throw new Error("Adobe Acrobat’s trusted-certificate list is damaged or in an unexpected format, so it couldn’t be imported.");
}
function isAcrobatTrustList(bytes) {
	return Buffer.from(bytes.subarray(0, 16)).toString("latin1").startsWith("%PPKLITE");
}
/** Every certificate entry in the file, with its trust mask. */
function readAcrobatTrustList(bytes) {
	const text = Buffer.from(bytes).toString("latin1");
	const entries = [];
	for (const match of text.matchAll(/\d+ 0 obj\s*<<\s*\/ABEType 1\b/g)) {
		const start = match.index;
		const end = text.indexOf("endobj", start);
		if (end < 0) break;
		const body = text.slice(start, end);
		let der;
		let after;
		const literalAt = body.indexOf("/Cert(");
		if (literalAt >= 0) {
			const parsed = literal$1(text, start + literalAt + 5);
			der = parsed.bytes;
			after = text.slice(parsed.end, end);
		} else {
			const hex = /\/Cert<([0-9A-Fa-f\s]+)>/.exec(body);
			if (!hex) continue;
			der = Buffer.from(hex[1].replace(/\s+/g, ""), "hex");
			after = body.slice(hex.index + hex[0].length);
		}
		const trust = Number(/\/Trust (\d+)/.exec(after)?.[1] ?? 0);
		entries.push({
			der,
			trust
		});
	}
	return entries;
}
/** The certificates in the file that Acrobat trusts for checking signatures. */
function acrobatAnchors(bytes) {
	return readAcrobatTrustList(bytes).filter((entry) => (entry.trust & TRUST_FOR_SIGNATURES) !== 0).map((entry) => entry.der);
}
// src/main/trust/store.ts
var sha256 = (der) => createHash("sha256").update(der).digest("hex");
/** The common name (or organisation) in a name Node wrote as one "KEY=value" per line. */
function commonName(name) {
	const lines = name.split("\n");
	const find = (key) => lines.find((line) => line.startsWith(`${key}=`))?.slice(key.length + 1);
	return find("CN") ?? find("O") ?? lines[0] ?? "";
}
/** What a user-facing label says about where an anchor came from. */
var sourceName = (anchor) => anchor.kind === "acrobat" ? "Adobe Acrobat’s trusted certificates" : anchor.kind === "file" ? anchor.label : "a certificate you added";
var TrustStore = class {
	dir;
	anchors = /* @__PURE__ */ new Map();
	bySubject = /* @__PURE__ */ new Map();
	online = true;
	constructor(dir) {
		this.dir = dir;
	}
	get file() {
		return join(this.dir, "anchors.json");
	}
	async load() {
		this.anchors.clear();
		this.bySubject.clear();
		let parsed;
		try {
			parsed = JSON.parse(await readFile(this.file, "utf8"));
		} catch {
			return;
		}
		this.online = parsed.online !== false;
		for (const stored of parsed.anchors ?? []) this.index(Buffer.from(stored.der, "base64"), stored.kind, stored.label);
	}
	index(der, kind, label) {
		let x509;
		try {
			x509 = new X509Certificate(der);
		} catch {
			return false;
		}
		const id = sha256(der);
		const existing = this.anchors.get(id);
		if (existing && (existing.kind === "user" || kind !== "user")) return false;
		const anchor = {
			sha256: id,
			der,
			x509,
			kind,
			label
		};
		this.anchors.set(id, anchor);
		const list = this.bySubject.get(x509.subject) ?? [];
		this.bySubject.set(x509.subject, [...list.filter((a) => a.sha256 !== id), anchor]);
		return true;
	}
	async save() {
		await mkdir(this.dir, { recursive: true });
		const anchors = [...this.anchors.values()].map((a) => ({
			der: a.der.toString("base64"),
			kind: a.kind,
			label: a.label
		}));
		const temporary = `${this.file}.tmp`;
		await writeFile(temporary, JSON.stringify({
			version: 1,
			online: this.online,
			anchors
		}));
		await rename(temporary, this.file);
	}
	get(id) {
		return this.anchors.get(id);
	}
	/** Anchors whose subject is exactly this name (the way Node writes it). */
	withSubject(subject) {
		return this.bySubject.get(subject) ?? [];
	}
	get size() {
		return this.anchors.size;
	}
	list() {
		return [...this.anchors.values()].map((a) => ({
			sha256: a.sha256,
			subject: commonName(a.x509.subject),
			issuer: commonName(a.x509.issuer),
			notAfter: new Date(a.x509.validTo).toISOString(),
			kind: a.kind,
			label: a.label
		}));
	}
	async add(certificates, kind, label) {
		let added = 0;
		for (const der of certificates) if (this.index(der, kind, label)) added++;
		if (added > 0) await this.save();
		return {
			added,
			skipped: certificates.length - added
		};
	}
	async remove(id) {
		const anchor = this.anchors.get(id);
		if (!anchor) return;
		this.anchors.delete(id);
		this.bySubject.set(anchor.x509.subject, (this.bySubject.get(anchor.x509.subject) ?? []).filter((a) => a.sha256 !== id));
		await this.save();
	}
	async setOnline(online) {
		this.online = online;
		await this.save();
	}
};
/** Certificates held by a file: PEM, a single DER certificate, a PKCS#7 bundle, or Acrobat's trust list. */
function certificatesInFile(bytes) {
	if (isAcrobatTrustList(bytes)) return acrobatAnchors(bytes);
	const buffer = Buffer.from(bytes);
	const pem = certificatesFromPem(buffer.toString("latin1"));
	if (pem.length > 0) return pem;
	try {
		return [new X509Certificate(buffer).raw];
	} catch {}
	try {
		return certificatesFromCms(buffer);
	} catch {
		return [];
	}
}
// src/main/trust/validate.ts
var MAX_DOWNLOAD = 33554432;
var SIGNING_USAGES = /* @__PURE__ */ new Set([
	"2.5.29.37.0",
	"1.3.6.1.5.5.7.3.4",
	"1.2.840.113583.1.1.5",
	"1.3.6.1.4.1.311.10.3.12",
	"1.3.6.1.5.5.7.3.36"
]);
function wrap(der) {
	try {
		return {
			x: new X509Certificate(der),
			der,
			id: sha256(der)
		};
	} catch {
		return null;
	}
}
var issuedBy = (child, parent) => {
	try {
		return child.checkIssued(parent) && child.verify(parent.publicKey);
	} catch {
		return false;
	}
};
async function downloadBytes(url) {
	const response = await fetch(url, { signal: AbortSignal.timeout(1e4) });
	if (!response.ok) throw new Error(`The server returned an error (${response.status}).`);
	if (Number(response.headers.get("content-length") ?? 0) > MAX_DOWNLOAD) throw new Error("The download was too large to use.");
	const bytes = Buffer.from(await response.arrayBuffer());
	if (bytes.length > MAX_DOWNLOAD) throw new Error("The download was too large to use.");
	return bytes;
}
function findPath(leaf, pool, store) {
	const walk = (current, path) => {
		const anchor = store.get(current.id);
		if (anchor) return {
			path,
			anchor
		};
		if (path.length > 10) return {
			path,
			anchor: null
		};
		const seen = new Set(path.map((cert) => cert.id));
		const candidates = [...store.withSubject(current.x.issuer).map((a) => ({
			x: a.x509,
			der: a.der,
			id: a.sha256
		})), ...pool.get(current.x.issuer) ?? []].filter((cert, index, all) => !seen.has(cert.id) && all.findIndex((other) => other.id === cert.id) === index);
		let best = {
			path,
			anchor: null
		};
		for (const candidate of candidates) {
			if (!issuedBy(current.x, candidate.x)) continue;
			const result = walk(candidate, [...path, candidate]);
			if (result.anchor) return result;
			if (result.path.length > best.path.length) best = result;
		}
		return best;
	};
	return walk(leaf, [leaf]);
}
var aiaAddresses = (x) => [...(x.infoAccess ?? "").matchAll(/CA Issuers - URI:(https?:\/\/\S+)/gi)].map((match) => match[1]);
async function fetchIssuers(x, ctx) {
	const fetchBytes = ctx.fetchBytes ?? downloadBytes;
	const found = [];
	for (const address of aiaAddresses(x)) try {
		const bytes = await fetchBytes(address);
		const ders = wrap(bytes) ? [bytes] : certificatesFromCms(bytes);
		for (const der of ders) {
			const cert = wrap(der);
			if (cert) found.push(cert);
		}
	} catch {}
	return found;
}
async function loadCrl(url, ctx) {
	const file = join(ctx.cacheDir, `${createHash("sha1").update(url).digest("hex")}.crl`);
	try {
		const cached = await readFile(file);
		const crl = parseCrl(cached);
		if (!crl.nextUpdate || crl.nextUpdate.getTime() > Date.now()) return cached;
	} catch {}
	if (!ctx.store.online) return null;
	const bytes = await (ctx.fetchBytes ?? downloadBytes)(url);
	parseCrl(bytes);
	await mkdir(ctx.cacheDir, { recursive: true });
	await writeFile(file, bytes);
	return bytes;
}
/** Whether `crl` speaks for `issuer` and is current as of `when`; the verdict on `serial` if so, else why not. */
function readCrl(der, issuer, serial, when) {
	const crl = parseCrl(der);
	if (crl.delta) return {
		state: "none",
		why: "a partial revocation list"
	};
	if (!crl.issuer.equals(certificateParts(issuer.der).subject)) return {
		state: "none",
		why: "a revocation list from another issuer"
	};
	if (!verifyRaw(hashForSignatureAlgorithm(crl.signatureAlgorithm), issuer.x.publicKey, crl.tbs, crl.signature)) return {
		state: "none",
		why: "a revocation list whose signature doesn’t check out"
	};
	if (crl.nextUpdate && when.getTime() > crl.nextUpdate.getTime()) return {
		state: "none",
		why: "an out-of-date revocation list"
	};
	if (crl.thisUpdate.getTime() > when.getTime() + 864e5) return {
		state: "none",
		why: "a revocation list dated after the check"
	};
	const entry = crl.revoked.get(serial);
	return entry && entry.reason !== 8 ? {
		state: "revoked",
		at: entry.at,
		reason: entry.reason
	} : { state: "good" };
}
async function revocationOf(cert, issuer, at, embedded, ctx) {
	const serial = certificateParts(cert.der).serial;
	let why = "the certificate doesn’t say where to check for revocation";
	for (const der of embedded) try {
		const outcome = readCrl(der, issuer, serial, at);
		if (outcome.state !== "none") return outcome;
	} catch {}
	for (const address of crlAddresses(certificateParts(cert.der))) try {
		const der = await loadCrl(address, ctx);
		if (!der) {
			why = "the revocation list isn’t saved and internet access is turned off";
			continue;
		}
		const outcome = readCrl(der, issuer, serial, /* @__PURE__ */ new Date());
		if (outcome.state !== "none") return outcome;
		why = `${address} gave ${outcome.why}`;
	} catch (error) {
		const cause = error?.cause;
		why = `${address} couldn’t be downloaded (${cause?.code ?? cause?.message ?? (error instanceof Error ? error.message : String(error))})`;
	}
	return {
		state: "none",
		why
	};
}
var toEntry = (cert, role) => ({
	subject: commonName(cert.x.subject),
	issuer: commonName(cert.x.issuer),
	notBefore: new Date(cert.x.validFrom).toISOString(),
	notAfter: new Date(cert.x.validTo).toISOString(),
	sha256: cert.id,
	der: cert.der.toString("base64"),
	role
});
var UNCHECKED = {
	state: "unchecked",
	source: "",
	path: [],
	revocation: "unchecked",
	referenceTime: "",
	timeFrom: "now",
	notes: [],
	problems: []
};
async function evaluateTrust(request, ctx) {
	const leaf = wrap(request.signer);
	if (!leaf) return {
		...UNCHECKED,
		problems: ["Folio couldn’t read the signer’s certificate."]
	};
	const when = request.at ?? /* @__PURE__ */ new Date();
	const notes = [];
	const problems = [];
	const pool = /* @__PURE__ */ new Map();
	const addToPool = (cert) => {
		const list = pool.get(cert.x.subject) ?? [];
		if (!list.some((other) => other.id === cert.id)) pool.set(cert.x.subject, [...list, cert]);
	};
	for (const der of request.pool) {
		const cert = wrap(der);
		if (cert) addToPool(cert);
	}
	let found = findPath(leaf, pool, ctx.store);
	for (let round = 0; round < 3 && !found.anchor && ctx.store.online; round++) {
		const top = found.path[found.path.length - 1];
		if (top.x.checkIssued(top.x)) break;
		const fetched = await fetchIssuers(top.x, ctx);
		if (fetched.length === 0) break;
		fetched.forEach(addToPool);
		const next = findPath(leaf, pool, ctx.store);
		if (next.path.length <= found.path.length && !next.anchor) break;
		found = next;
	}
	const { path, anchor } = found;
	const name = (index) => `“${commonName(path[index].x.subject)}”`;
	path.forEach((cert, index) => {
		if (when.getTime() < new Date(cert.x.validFrom).getTime()) problems.push(`${name(index)} wasn’t valid yet when the document was signed.`);
		if (when.getTime() > new Date(cert.x.validTo).getTime()) problems.push(`${name(index)} had expired when the document was signed.`);
	});
	for (let index = 1; index < path.length - (anchor ? 1 : 0); index++) if (!path[index].x.ca) problems.push(`${name(index)} isn’t allowed to vouch for other certificates.`);
	const usages = leaf.x.keyUsage ?? [];
	if (usages.length > 0 && !usages.some((usage) => SIGNING_USAGES.has(usage))) notes.push("The signer’s certificate wasn’t issued for signing documents.");
	let revocation = "unchecked";
	if (anchor && problems.length === 0) {
		const outcomes = await Promise.all(path.slice(0, -1).map((cert, index) => revocationOf(cert, path[index + 1], when, request.embeddedCrls, ctx)));
		const revoked = outcomes.findIndex((outcome) => outcome.state === "revoked");
		if (revoked >= 0) {
			const outcome = outcomes[revoked];
			revocation = "revoked";
			problems.push(`${name(revoked)} was revoked on ${outcome.at.toLocaleDateString(void 0, {
				year: "numeric",
				month: "long",
				day: "numeric"
			})}.`);
		} else if (outcomes.length > 0 && outcomes.every((outcome) => outcome.state === "good")) revocation = "good";
		else outcomes.forEach((outcome, index) => {
			if (outcome.state === "none") notes.push(`Folio couldn’t check whether ${name(index)} was revoked: ${outcome.why}.`);
		});
	}
	const timeFrom = request.at ? "signer-clock" : "now";
	const result = {
		state: "untrusted",
		source: "",
		path: path.map((cert, index) => toEntry(cert, index === 0 ? "signer" : index === path.length - 1 ? anchor ? "anchor" : "top" : "intermediate")),
		revocation,
		referenceTime: when.toISOString(),
		timeFrom,
		notes,
		problems
	};
	if (!anchor) {
		const top = path[path.length - 1];
		result.notes.unshift(path.length === 1 && top.x.checkIssued(top.x) ? "The signer’s certificate is self-signed and is not in your trusted certificates." : `The certificate path ends at “${commonName(top.x.subject)}”, which is not in your trusted certificates.`);
		return result;
	}
	result.source = sourceName(anchor);
	result.state = problems.length > 0 ? "failed" : "trusted";
	if (result.state === "trusted") {
		result.notes.unshift("Every certificate linking the signer to a trusted certificate was valid when the document was signed.");
		if (revocation === "good") result.notes.push("None of those certificates has been revoked.");
	}
	result.notes.push(timeFrom === "signer-clock" ? "The signing time is from the clock on the signer’s computer." : "The signature has no signing time, so today’s date was used.");
	result.notes.push(`Source of trust: ${result.source}.`);
	return result;
}
// src/main/signing.ts
var PLACEHOLDER_HEX = 16384;
var RANGE_PLACEHOLDER = 9999999999;
var SHA256 = forge.pki.oids["sha256"];
promisify(generateKeyPair);
function openIdentity(pkcs12, password) {
	let parsed;
	try {
		parsed = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(Buffer.from(pkcs12).toString("binary")), password);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		if (/mac|password/i.test(message)) throw new Error("That password isn’t correct. Try again.");
		throw new Error("This file isn’t a digital ID. Choose a .pfx or .p12 file.");
	}
	const keys = parsed.getBags({ bagType: forge.pki.oids["pkcs8ShroudedKeyBag"] })[forge.pki.oids["pkcs8ShroudedKeyBag"]] ?? [];
	const plain = parsed.getBags({ bagType: forge.pki.oids["keyBag"] })[forge.pki.oids["keyBag"]] ?? [];
	const key = [...keys, ...plain][0]?.key;
	const certificates = (parsed.getBags({ bagType: forge.pki.oids["certBag"] })[forge.pki.oids["certBag"]] ?? []).map((bag) => bag.cert).filter((cert) => !!cert);
	if (!key || certificates.length === 0) throw new Error("This digital ID is missing its private key or certificate, so it can’t sign. Choose a different digital ID.");
	const modulus = key.n.toString(16);
	return {
		key,
		certificate: certificates.find((cert) => cert.publicKey.n.toString(16) === modulus) ?? certificates[0],
		chain: certificates
	};
}
var field = (certificate, name, issuer = false) => String((issuer ? certificate.issuer : certificate.subject).getField(name)?.value ?? "");
function describeCertificate(certificate) {
	return {
		subject: field(certificate, "CN") || field(certificate, "O") || "Unnamed",
		organization: field(certificate, "O"),
		email: field(certificate, "E") || field(certificate, "emailAddress"),
		issuer: field(certificate, "CN", true) || field(certificate, "O", true) || "Unknown",
		notBefore: certificate.validity.notBefore.toISOString(),
		notAfter: certificate.validity.notAfter.toISOString(),
		selfSigned: certificate.isIssuer(certificate)
	};
}
var pdfDate = (date) => {
	const p = (n) => String(n).padStart(2, "0");
	return `D:${date.getUTCFullYear()}${p(date.getUTCMonth() + 1)}${p(date.getUTCDate())}${p(date.getUTCHours())}${p(date.getUTCMinutes())}${p(date.getUTCSeconds())}Z`;
};
/** Escapes text for a PDF literal string in a content stream. */
var literal = (text) => text.replace(/[\\()]/g, "\\$&").replace(/[^\x20-\x7e]/g, "?");
/** Adds an empty signature field (with a visible appearance if asked) and reserves room for the signature. */
async function addPlaceholder(pdf, options, signer) {
	let doc;
	try {
		doc = await PDFDocument.load(pdf, { updateMetadata: false });
	} catch {
		throw new Error("Folio can’t sign this file as it is. If it’s password protected, remove the password first, then try again.");
	}
	const { context } = doc;
	const page = doc.getPage(Math.max(0, Math.min(doc.getPageCount() - 1, options.page)));
	const now = /* @__PURE__ */ new Date();
	const dictionary = {
		Type: "Sig",
		Filter: "Adobe.PPKLite",
		SubFilter: "adbe.pkcs7.detached",
		ByteRange: [
			0,
			RANGE_PLACEHOLDER,
			RANGE_PLACEHOLDER,
			RANGE_PLACEHOLDER
		],
		Contents: PDFHexString.of("0".repeat(PLACEHOLDER_HEX)),
		M: PDFString.of(pdfDate(now)),
		Name: PDFString.of(literal(signer))
	};
	if (options.reason) dictionary["Reason"] = PDFString.of(literal(options.reason));
	if (options.location) dictionary["Location"] = PDFString.of(literal(options.location));
	if (options.contact) dictionary["ContactInfo"] = PDFString.of(literal(options.contact));
	const signature = context.register(context.obj(dictionary));
	let rect = [
		0,
		0,
		0,
		0
	];
	let appearance;
	if (options.rect) {
		const { width: pageWidth, height: pageHeight } = page.getSize();
		const left = Math.max(0, options.rect.x);
		const top = Math.max(0, options.rect.y);
		const width = Math.min(options.rect.width, pageWidth - left);
		const height = Math.min(options.rect.height, pageHeight - top);
		rect = [
			left,
			pageHeight - top - height,
			left + width,
			pageHeight - top
		];
		const font = await doc.embedFont(StandardFonts.Helvetica);
		const size = Math.max(6, Math.min(10, height / 5));
		const lines = [`Digitally signed by ${signer}`, `Date: ${now.toISOString().slice(0, 19).replace("T", " ")} UTC`];
		if (options.reason) lines.push(`Reason: ${options.reason}`);
		if (options.location) lines.push(`Location: ${options.location}`);
		const text = lines.map((line, index) => `BT /Helv ${size} Tf 4 ${height - size - 3 - index * (size + 2)} Td (${literal(line)}) Tj ET`).join("\n");
		appearance = context.register(context.stream(`q 0.4 0.4 0.4 RG 0.75 w 0.5 0.5 ${width - 1} ${height - 1} re S Q\n${text}`, {
			Type: "XObject",
			Subtype: "Form",
			BBox: [
				0,
				0,
				width,
				height
			],
			Resources: { Font: { Helv: font.ref } }
		}));
	}
	const widget = context.register(context.obj({
		Type: "Annot",
		Subtype: "Widget",
		FT: "Sig",
		T: PDFString.of(options.fieldName || `Signature${Date.now() % 1e5}`),
		F: 132,
		Rect: rect,
		P: page.ref,
		V: signature,
		...appearance ? { AP: { N: appearance } } : {}
	}));
	const annotations = page.node.Annots() ?? context.obj([]);
	annotations.push(widget);
	page.node.set(PDFName.of("Annots"), annotations);
	let form = doc.catalog.lookupMaybe(PDFName.of("AcroForm"), PDFDict);
	if (!form) {
		form = context.obj({ Fields: [] });
		doc.catalog.set(PDFName.of("AcroForm"), context.register(form));
	}
	form.lookup(PDFName.of("Fields"), PDFArray).push(widget);
	form.set(PDFName.of("SigFlags"), context.obj(3));
	return doc.save({ useObjectStreams: false });
}
/** Reserves room for a signature and fixes the byte ranges around it. */
async function prepareSignature(pdf, options, signer) {
	return fixRanges(await addPlaceholder(pdf, options, signer));
}
/** Fixes the byte ranges around the space a placeholder signature reserved. */
function fixRanges(placeholder) {
	const prepared = Buffer.from(placeholder);
	const text = prepared.toString("latin1");
	const contentsAt = text.lastIndexOf("/Contents <" + "0".repeat(64));
	const rangeMatch = new RegExp(`/ByteRange\\s*\\[\\s*0\\s+${RANGE_PLACEHOLDER}\\s+${RANGE_PLACEHOLDER}\\s+${RANGE_PLACEHOLDER}\\s*\\]`).exec(text);
	if (contentsAt < 0 || !rangeMatch) throw new Error("Folio couldn’t prepare the file for signing. Try again.");
	const start = contentsAt + 10;
	const end = start + 1 + PLACEHOLDER_HEX + 1;
	const ranges = [
		0,
		start,
		end,
		prepared.length - end
	];
	const replacement = `/ByteRange [0 ${ranges[1]} ${ranges[2]} ${ranges[3]}]`.padEnd(rangeMatch[0].length, " ");
	prepared.write(replacement, rangeMatch.index, "latin1");
	return {
		file: prepared,
		start,
		signed: Buffer.concat([prepared.subarray(0, start), prepared.subarray(end)])
	};
}
/** Puts a DER CMS signature into the reserved space. The result must be written to disk as it is. */
function embedSignature(prepared, der) {
	const hex = der.toString("hex");
	if (hex.length > PLACEHOLDER_HEX) throw new Error("This digital ID’s certificate chain is too large to fit in a signature. Use a digital ID with a shorter chain.");
	const file = Buffer.from(prepared.file);
	file.write(hex.padEnd(PLACEHOLDER_HEX, "0"), prepared.start + 1, "latin1");
	return Uint8Array.from(file);
}
/** Signs a PDF with a digital ID. The result must be written to disk as it is. */
async function signPdf(pdf, pkcs12, options) {
	const identity = openIdentity(pkcs12, options.password);
	const signer = describeCertificate(identity.certificate).subject;
	const prepared = await prepareSignature(pdf, options, signer);
	const p7 = forge.pkcs7.createSignedData();
	p7.content = forge.util.createBuffer(prepared.signed.toString("binary"));
	for (const certificate of identity.chain) p7.addCertificate(certificate);
	p7.addSigner({
		key: identity.key,
		certificate: identity.certificate,
		digestAlgorithm: SHA256,
		authenticatedAttributes: [
			{
				type: forge.pki.oids["contentType"],
				value: forge.pki.oids["data"]
			},
			{ type: forge.pki.oids["messageDigest"] },
			{
				type: forge.pki.oids["signingTime"],
				value: /* @__PURE__ */ new Date()
			}
		]
	});
	p7.sign({ detached: true });
	return embedSignature(prepared, Buffer.from(forge.asn1.toDer(p7.toAsn1()).getBytes(), "binary"));
}
var ASN1 = forge.asn1;
var HASHES = {
	[forge.pki.oids["sha1"]]: "sha1",
	[forge.pki.oids["sha256"]]: "sha256",
	[forge.pki.oids["sha384"]]: "sha384",
	[forge.pki.oids["sha512"]]: "sha512"
};
var SUBJECT_KEY_IDENTIFIER = "2.5.29.14";
var bin = (text) => Buffer.from(text, "binary");
var derOf = (node) => bin(ASN1.toDer(node).getBytes());
function attribute(attributes, oid) {
	for (const entry of attributes) {
		const value = entry.value;
		if (ASN1.derToOid(value[0].value) === oid) return value[1].value[0];
	}
}
function pdfString(text, key) {
	const match = new RegExp(`/${key}\\s*(\\((?:\\\\.|[^\\\\)])*\\)|<[0-9A-Fa-f\\s]*>)`).exec(text);
	if (!match) return "";
	const raw = match[1];
	if (raw.startsWith("<")) {
		const hex = raw.slice(1, -1).replace(/\s/g, "");
		const bytes = Buffer.from(hex, "hex");
		return bytes[0] === 254 && bytes[1] === 255 ? bytes.subarray(2).swap16().toString("utf16le") : bytes.toString("latin1");
	}
	return raw.slice(1, -1).replace(/\\([\\()])/g, "$1");
}
/** The number of the object that starts at `at` (the position of its " obj"), or null. */
var objectNumberAt = (text, at) => {
	const found = /(\d+)\s+\d+$/.exec(text.slice(Math.max(0, at - 24), at));
	return found ? Number(found[1]) : null;
};
/** The value of one field in a name Node wrote as "KEY=value" lines. */
var nameField = (name, ...keys) => {
	for (const key of keys) {
		const line = name.split("\n").find((candidate) => candidate.startsWith(`${key}=`));
		if (line) return line.slice(key.length + 1);
	}
	return "";
};
function describeX509(certificate) {
	return {
		subject: nameField(certificate.subject, "CN", "O") || "Unnamed",
		organization: nameField(certificate.subject, "O"),
		email: nameField(certificate.subject, "emailAddress", "E"),
		issuer: nameField(certificate.issuer, "CN", "O") || "Unknown",
		notBefore: new Date(certificate.validFrom).toISOString(),
		notAfter: new Date(certificate.validTo).toISOString(),
		selfSigned: certificate.subject === certificate.issuer
	};
}
/** The certificate a SignerInfo names, by issuer and serial number or by key identifier. */
function findSigner(signerInfo, certificates) {
	const identifier = signerInfo[1];
	if (identifier.tagClass === ASN1.Class.CONTEXT_SPECIFIC) {
		const keyId = bin(identifier.value);
		return certificates.find((cert) => {
			const extension = certificateParts(cert.der).extensions.get(SUBJECT_KEY_IDENTIFIER);
			return extension !== void 0 && parse(extension).value === keyId.toString("binary");
		});
	}
	const [issuer, serialNode] = identifier.value;
	const serial = forge.util.bytesToHex(serialNode.value).replace(/^0+(?=.)/, "");
	const issuerDer = derOf(issuer);
	const sameSerial = certificates.filter((cert) => certificateParts(cert.der).serial === serial);
	return sameSerial.find((cert) => certificateParts(cert.der).issuer.equals(issuerDer)) ?? sameSerial[0];
}
/** Checks every digital signature in a PDF: that the signed bytes are unchanged, the signature is genuine, and whether a trusted certificate authority vouches for the signer. */
async function verifySignatures(pdf, trust, hints = []) {
	const buffer = Buffer.from(pdf);
	const text = buffer.toString("latin1");
	const protectedFile = /\/Encrypt\s*(?:<<|\d+\s+\d+\s+R)/.test(text);
	const reports = [];
	for (const match of text.matchAll(/\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g)) {
		const [a, b, c, d] = match.slice(1).map(Number);
		const dictionaryStart = Math.max(0, text.lastIndexOf("<<", match.index));
		const around = text.slice(dictionaryStart, Math.min(text.length, c + 800));
		const objectStart = Math.max(0, text.lastIndexOf(" obj", match.index));
		const objectText = text.slice(objectStart, Math.max(match.index, text.indexOf("endobj", match.index)));
		const certified = /\/DocMDP\b/.test(objectText) ? Number(/\/P\s+([123])\b/.exec(objectText)?.[1] ?? 2) : null;
		let fieldName = "";
		let fieldObjectId = null;
		const signatureObject = objectNumberAt(text, objectStart);
		if (signatureObject !== null) {
			const holders = [...text.matchAll(new RegExp(`/V\\s+${signatureObject}\\s+\\d+\\s+R\\b`, "g"))];
			const holder = holders[holders.length - 1];
			if (holder) {
				const holderStart = text.lastIndexOf(" obj", holder.index);
				fieldObjectId = objectNumberAt(text, holderStart);
				fieldName = pdfString(text.slice(holderStart, text.indexOf("endobj", holder.index)), "T");
			}
		}
		const hint = hints.find((candidate) => candidate.fieldObjectId === fieldObjectId);
		const own = (key) => protectedFile ? "" : pdfString(around, key);
		const base = {
			fieldName: hint ? hint.fieldName : protectedFile ? "" : fieldName,
			fieldObjectId,
			signer: "Unknown",
			issuer: "",
			signedAt: null,
			reason: hint ? hint.reason : own("Reason"),
			location: hint ? hint.location : own("Location"),
			status: "invalid",
			wholeFile: a === 0 && c + d === buffer.length,
			selfSigned: false,
			notBefore: "",
			notAfter: "",
			message: "",
			trust: UNCHECKED,
			certification: certified
		};
		try {
			if (a !== 0 || b <= 0 || c < b || c + d > buffer.length) throw new Error("This signature is damaged or in a format Folio can’t read.");
			const gap = buffer.subarray(b, c).toString("latin1");
			const hex = /^<([0-9A-Fa-f]*)>$/.exec(gap.trim())?.[1];
			if (!hex) throw new Error("This signature has no data, so Folio can’t check it.");
			const signedData = ASN1.fromDer(Buffer.from(hex, "hex").toString("binary"), {
				strict: false,
				parseAllBytes: false
			}).value[1].value[0];
			const parts = signedData.value;
			const certificates = parts.filter((part) => part.tagClass === ASN1.Class.CONTEXT_SPECIFIC && part.type === 0).flatMap((part) => part.value.filter((node) => node.type === ASN1.Type.SEQUENCE).map(derOf)).flatMap((der) => {
				try {
					return [{
						der,
						x509: new X509Certificate(der)
					}];
				} catch {
					return [];
				}
			});
			const signerInfo = parts[parts.length - 1].value[0].value;
			const signerCertificate = findSigner(signerInfo, certificates) ?? certificates[0];
			if (!signerCertificate) throw new Error("This signature doesn’t include the signer’s certificate, so Folio can’t check it.");
			const described = describeX509(signerCertificate.x509);
			Object.assign(base, described, { signer: described.subject });
			const hashName = HASHES[ASN1.derToOid(signerInfo[2].value[0].value)];
			if (!hashName) throw new Error("This signature uses a method Folio can’t check yet.");
			const attributesNode = signerInfo.find((part) => part.tagClass === ASN1.Class.CONTEXT_SPECIFIC && part.type === 0);
			const encryptedDigest = signerInfo.filter((part) => part.type === ASN1.Type.OCTETSTRING).pop();
			if (!attributesNode || !encryptedDigest) throw new Error("This signature is incomplete, so Folio can’t check it.");
			const digest = createHash(hashName).update(buffer.subarray(a, a + b)).update(buffer.subarray(c, c + d)).digest();
			const attributes = attributesNode.value;
			const expected = attribute(attributes, forge.pki.oids["messageDigest"])?.value;
			const documentIntact = expected !== void 0 && bin(expected).equals(digest);
			const set = ASN1.create(ASN1.Class.UNIVERSAL, ASN1.Type.SET, true, attributes);
			const signatureGenuine = verifyRaw(hashName, signerCertificate.x509.publicKey, derOf(set), bin(encryptedDigest.value));
			let signedAt = null;
			const signingTime = attribute(attributes, forge.pki.oids["signingTime"]);
			if (signingTime && typeof signingTime.value === "string") {
				signedAt = signingTime.type === ASN1.Type.UTCTIME ? ASN1.utcTimeToDate(signingTime.value) : ASN1.generalizedTimeToDate(signingTime.value);
				base.signedAt = signedAt.toISOString();
			}
			if (!signedAt) {
				signedAt = hint ? hint.signedAt ? new Date(hint.signedAt) : null : protectedFile ? null : parsePdfDate(pdfString(objectText, "M"));
				if (signedAt && Number.isNaN(signedAt.getTime())) signedAt = null;
				if (signedAt) base.signedAt = signedAt.toISOString();
			}
			if (signatureGenuine && trust) {
				const embeddedCrls = [...crlsFromCms(signedData)];
				const archival = attribute(attributes, OID.revocationInfoArchival);
				if (archival) embeddedCrls.push(...crlsFromArchival(archival));
				base.trust = await evaluateTrust({
					signer: signerCertificate.der,
					pool: certificates.filter((cert) => cert !== signerCertificate).map((cert) => cert.der),
					embeddedCrls,
					at: signedAt
				}, trust);
			}
			if (!signatureGenuine) {
				base.status = "invalid";
				base.message = "The signature doesn’t match the signer’s certificate, so it can’t be trusted.";
			} else if (!documentIntact) {
				base.status = "modified";
				base.message = "The document was changed after it was signed.";
			} else if (!base.wholeFile) {
				base.status = "modified";
				base.message = "The signed content is unchanged, but something was added to the file after signing.";
			} else {
				base.status = "valid";
				base.message = base.selfSigned && base.trust.state !== "trusted" ? "The document hasn’t changed since it was signed. The certificate is self-signed, so no one else confirms who the signer is." : base.trust.state === "trusted" ? `The document hasn’t changed since it was signed, and the signer’s certificate is trusted.` : base.trust.state === "failed" ? `The document hasn’t changed since it was signed, but the signer’s certificate has a problem: ${base.trust.problems[0]}` : "The document hasn’t changed since it was signed, but none of your trusted certificates vouches for the signer yet. Add the signer’s certificate to trust it.";
			}
		} catch (error) {
			base.status = "unsupported";
			base.message = error instanceof Error ? error.message : String(error);
		}
		reports.push(base);
	}
	return reports;
}
// src/renderer/src/engine/signatureLook.ts
var IDENTITY = [
	1,
	0,
	0,
	1,
	0,
	0
];
/** The transform that does `first`, then `second` (row-vector convention, as in PDF). */
var then = (first, second) => [
	first[0] * second[0] + first[1] * second[2],
	first[0] * second[1] + first[1] * second[3],
	first[2] * second[0] + first[3] * second[2],
	first[2] * second[1] + first[3] * second[3],
	first[4] * second[0] + first[5] * second[2] + second[4],
	first[4] * second[1] + first[5] * second[3] + second[5]
];
var DELIMITERS = "()<>[]{}/%";
var ESCAPES = {
	n: "\n",
	r: "\r",
	t: "	",
	b: "\b",
	f: "\f",
	"(": "(",
	")": ")",
	"\\": "\\"
};
function tokenize(text) {
	const tokens = [];
	let i = 0;
	while (i < text.length) {
		const c = text[i];
		if (/\s/.test(c)) i++;
		else if (c === "%") while (i < text.length && text[i] !== "\n" && text[i] !== "\r") i++;
		else if (c === "(") {
			let depth = 1;
			let value = "";
			i++;
			while (i < text.length && depth > 0) {
				const d = text[i++];
				if (d === "\\") {
					const e = text[i++];
					if (e >= "0" && e <= "7") {
						let octal = e;
						while (octal.length < 3 && text[i] >= "0" && text[i] <= "7") octal += text[i++];
						value += String.fromCharCode(parseInt(octal, 8) & 255);
					} else value += ESCAPES[e] ?? e;
				} else if (d === "(") {
					depth++;
					value += d;
				} else if (d === ")") {
					if (--depth > 0) value += d;
				} else value += d;
			}
			tokens.push({
				kind: "str",
				value
			});
		} else if (c === "<" && text[i + 1] !== "<") {
			const end = text.indexOf(">", i);
			const hex = text.slice(i + 1, end < 0 ? text.length : end).replace(/\s/g, "");
			let value = "";
			for (let k = 0; k < hex.length; k += 2) value += String.fromCharCode(parseInt(hex.slice(k, k + 2).padEnd(2, "0"), 16));
			tokens.push({
				kind: "str",
				value
			});
			i = end < 0 ? text.length : end + 1;
		} else if (c === "[" || c === "]") {
			tokens.push({
				kind: "op",
				value: c
			});
			i++;
		} else {
			const start = i++;
			if (c === "/") {
				while (i < text.length && !/\s/.test(text[i]) && !DELIMITERS.includes(text[i])) i++;
				tokens.push({
					kind: "name",
					value: text.slice(start + 1, i)
				});
			} else {
				while (i < text.length && !/\s/.test(text[i]) && !DELIMITERS.includes(text[i])) i++;
				const word = text.slice(start, i);
				tokens.push(/^[-+]?(\d+\.?\d*|\.\d+)$/.test(word) ? {
					kind: "num",
					value: Number(word)
				} : {
					kind: "op",
					value: word
				});
			}
		}
	}
	return tokens;
}
function decode(stream) {
	const bytes = stream instanceof PDFRawStream ? decodePDFRawStream(stream).decode() : stream.getContents();
	return new TextDecoder("latin1").decode(bytes);
}
var numbers = (value, count) => {
	if (!(value instanceof PDFArray) || value.size() < count) return null;
	const found = value.asArray().slice(0, count).map((item) => item instanceof PDFNumber ? item.asNumber() : NaN);
	return found.some(Number.isNaN) ? null : found;
};
var CALL = /q\s+((?:[-+]?[\d.]+\s+){6})cm\s+\/([^\s/<>[\]()]+)\s+Do\s+Q/g;
/** Splits a layered appearance into its drawing layers, each with the transform that places it in the outer box. */
function collect(context, form, ctm, leaves, depth) {
	const matrix = then(numbers(form.dict.get(PDFName.of("Matrix")), 6) ?? IDENTITY, ctm);
	const content = decode(form);
	const calls = [...content.matchAll(CALL)];
	const rest = content.replace(CALL, "").replace(/%[^\r\n]*/g, "").trim();
	const xobjects = form.dict.lookupMaybe(PDFName.of("Resources"), PDFDict)?.lookupMaybe(PDFName.of("XObject"), PDFDict);
	if (calls.length > 0 && rest === "" && xobjects && depth < 4) {
		for (const call of calls) {
			const child = xobjects.lookup(PDFName.of(call[2]));
			if (!(child instanceof PDFStream)) continue;
			collect(context, child, then(call[1].trim().split(/\s+/).map(Number), matrix), leaves, depth + 1);
		}
		return;
	}
	leaves.push({
		content,
		bbox: numbers(form.dict.get(PDFName.of("BBox")), 4) ?? [
			0,
			0,
			0,
			0
		],
		matrix
	});
}
var TEXT_OPERATORS = /* @__PURE__ */ new Set([
	"BT",
	"ET",
	"Tf",
	"Tm",
	"Td",
	"TD",
	"Tj",
	"TJ",
	"[",
	"]",
	"g",
	"rg",
	"k",
	"q",
	"Q"
]);
/** The text a layer shows, positioned in the outer box; null if the layer draws anything but text. */
function textRuns(content, matrix) {
	const tokens = tokenize(content);
	if (tokens.some((token) => token.kind === "op" && !TEXT_OPERATORS.has(token.value))) return null;
	const runs = [];
	let size = 0;
	let at = [0, 0];
	let operands = [];
	let pending = "";
	let inArray = false;
	for (const token of tokens) {
		if (token.kind !== "op") {
			if (token.kind === "str" && inArray) pending += token.value;
			else operands.push(token);
			continue;
		}
		const nums = operands.filter((operand) => operand.kind === "num").map((operand) => operand.value);
		switch (token.value) {
			case "[":
				inArray = true;
				pending = "";
				continue;
			case "]":
				inArray = false;
				operands.push({
					kind: "str",
					value: pending
				});
				continue;
			case "Tf":
				size = nums[0] ?? size;
				break;
			case "Tm":
				if (nums.length >= 6) at = [nums[4], nums[5]];
				break;
			case "Td":
			case "TD":
				if (nums.length >= 2) at = [at[0] + nums[0], at[1] + nums[1]];
				break;
			case "Tj":
			case "TJ": {
				const shown = operands.find((operand) => operand.kind === "str");
				if (shown && shown.kind === "str" && shown.value.trim() !== "") runs.push({
					x: at[0] * matrix[0] + at[1] * matrix[2] + matrix[4],
					y: at[0] * matrix[1] + at[1] * matrix[3] + matrix[5],
					size: size * Math.abs(matrix[3]),
					text: shown.value
				});
				break;
			}
		}
		operands = [];
	}
	return runs;
}
/** The text a dictionary holds under a key, decoded, or empty. */
function textOf(dict, key) {
	const value = dict.lookup(PDFName.of(key));
	return value && "decodeText" in value ? value.decodeText() : "";
}
function readSignatureLooks(doc, why = []) {
	return readSignatureFields(doc, why).looks;
}
/**
* Every signed field's texts (what the signature says about itself: its date, reason, place) and, for the fields whose
* appearance this app knows how to redraw, where the validity mark, status label and signature text sit.
*/
function readSignatureFields(doc, why = []) {
	const { context } = doc;
	const looks = [];
	const hints = [];
	for (const [ref, object] of context.enumerateIndirectObjects()) {
		if (!(object instanceof PDFDict)) continue;
		const signature = object.lookup(PDFName.of("V"));
		if (object.lookup(PDFName.of("FT"))?.toString() !== "/Sig" || !(signature instanceof PDFDict)) continue;
		hints.push({
			fieldObjectId: ref instanceof PDFRef ? ref.objectNumber : -1,
			fieldName: textOf(object, "T"),
			signedAt: parsePdfDate(textOf(signature, "M"))?.toISOString() ?? "",
			reason: textOf(signature, "Reason"),
			location: textOf(signature, "Location")
		});
		const normal = object.lookupMaybe(PDFName.of("AP"), PDFDict)?.lookup(PDFName.of("N"));
		if (!(normal instanceof PDFStream)) {
			why.push(`field ${ref.toString()}: no appearance stream`);
			continue;
		}
		const leaves = [];
		collect(context, normal, IDENTITY, leaves, 0);
		const box = numbers(normal.dict.get(PDFName.of("BBox")), 4);
		if (!box) {
			why.push(`field ${ref.toString()}: appearance has no BBox`);
			continue;
		}
		let mark = null;
		let label = null;
		const lines = [];
		let known = true;
		for (const leaf of leaves) {
			if (tokenize(leaf.content).length === 0) continue;
			if (/%\s*DS(Unknown|Valid|Invalid)/.test(leaf.content)) {
				const [x0, y0, x1, y1] = leaf.bbox;
				const corners = [
					[x0, y0],
					[x1, y0],
					[x0, y1],
					[x1, y1]
				].map(([x, y]) => [x * leaf.matrix[0] + y * leaf.matrix[2] + leaf.matrix[4], x * leaf.matrix[1] + y * leaf.matrix[3] + leaf.matrix[5]]);
				const xs = corners.map((corner) => corner[0]);
				const ys = corners.map((corner) => corner[1]);
				mark = {
					x: Math.min(...xs),
					y: Math.min(...ys),
					width: Math.max(...xs) - Math.min(...xs),
					height: Math.max(...ys) - Math.min(...ys)
				};
				continue;
			}
			const runs = textRuns(leaf.content, leaf.matrix);
			if (!runs || runs.length === 0) {
				why.push(`field ${ref.toString()}: a layer draws more than text (${leaf.content.slice(0, 60).replace(/s+/g, " ")})`);
				known = false;
				break;
			}
			if (/^signature/i.test(runs[0].text)) label = {
				x: runs[0].x,
				y: runs[0].y,
				size: runs[0].size
			};
			else lines.push(...runs);
		}
		if (!known || !mark || !label) {
			if (known) why.push(`field ${ref.toString()}: ${leaves.length} layers, mark ${mark ? "found" : "missing"}, label ${label ? "found" : "missing"}`);
			continue;
		}
		looks.push({
			fieldObjectId: ref instanceof PDFRef ? ref.objectNumber : null,
			fieldName: textOf(object, "T"),
			box,
			lines,
			mark,
			label
		});
	}
	return {
		looks,
		hints
	};
}
export { TrustStore, acrobatAnchors, certificatesInFile, commonName, embedSignature, fixRanges, parsePdfDate, prepareSignature, readAcrobatTrustList, readSignatureFields, readSignatureLooks, signPdf, verifySignatures };
