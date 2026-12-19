// /api/mcp - the students-db MCP server over Streamable HTTP, for Claude Desktop, Cursor or any MCP client.
// Stateless: a fresh server + transport per request, which is what serverless functions need.
// Off unless MCP_AUTH_TOKEN is set; clients send "Authorization: Bearer <MCP_AUTH_TOKEN>".
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createStudentsServer } from "@/lib/students-mcp";

export const maxDuration = 30;

async function handle(req: Request): Promise<Response> {
  const token = process.env.MCP_AUTH_TOKEN;
  if (!token) return Response.json({ error: "The MCP endpoint is off. Set MCP_AUTH_TOKEN to turn it on." }, { status: 404 });
  if (req.headers.get("authorization") !== `Bearer ${token}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const server = createStudentsServer();
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(req);
}

// Node.js runtime (the default): the MongoDB driver needs it.
export { handle as GET, handle as POST, handle as DELETE };
