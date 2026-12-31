#!/usr/bin/env node
export { SuLspServer, startStdioLspServer, type JsonRpcRequest, type JsonRpcResponse, type LspDiagnostic } from "./server.ts";

import { startStdioLspServer } from "./server.ts";

if (typeof process !== "undefined" && process.argv[1]?.includes("lsp")) {
  startStdioLspServer();
}
