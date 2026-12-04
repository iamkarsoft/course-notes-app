// pdfjs-dist doesn't ship type declarations for its worker entry point. We only need to pass
// `WorkerMessageHandler` through opaquely to `globalThis.pdfjsWorker` (see extractPdfText).
declare module "pdfjs-dist/legacy/build/pdf.worker.mjs" {
  export const WorkerMessageHandler: unknown;
}
