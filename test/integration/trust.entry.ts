// Entry point for the trust tests: bundled by trust.mjs (and tools/diagnose-signature.mjs) so the main-process modules can run under plain Node.
export { embedSignature, fixRanges, parsePdfDate, prepareSignature, signPdf, verifySignatures } from '../../src/main/signing'
export { acrobatAnchors, readAcrobatTrustList } from '../../src/main/trust/acrobat'
export { TrustStore, certificatesInFile } from '../../src/main/trust/store'
export { commonName } from '../../src/main/trust/validate'
export type { TrustContext } from '../../src/main/trust/validate'
export { readSignatureFields, readSignatureLooks } from '../../src/renderer/src/engine/signatureLook'
