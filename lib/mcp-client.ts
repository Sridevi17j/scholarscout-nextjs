// The agent's MCP client. It talks to lib/students-mcp.ts over an in-memory transport:
// a real MCP handshake (initialize, tools/list, tools/call), but inside the same serverless function.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createStudentsServer } from "./students-mcp";

export type McpTool = { name: string; description?: string; inputSchema: Record<string, unknown> };

export async function connectStudentsDb() {
  const server = createStudentsServer();
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: "scholarscout-agent", version: "1.0.0" });
  await client.connect(clientSide);

  const { tools } = await client.listTools();

  async function call(name: string, args: Record<string, unknown>): Promise<string> {
    const res = await client.callTool({ name, arguments: args });
    const content = (res.content as { type: string; text?: string }[] | undefined) ?? [];
    const text = content.map((c) => c.text ?? "").join("\n");
    return res.isError ? `Error from ${name}: ${text}` : text;
  }

  async function close() {
    await client.close().catch(() => {});
    await server.close().catch(() => {});
  }

  return { tools: tools as McpTool[], call, close };
}
