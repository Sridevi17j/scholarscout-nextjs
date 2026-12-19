/**
 * STUDENTS DB - our own MCP server in front of MongoDB.
 *
 * Tools:
 *   get_student              read one student by admission number (read-only)
 *   get_saved_scholarships   scholarships found by earlier web searches that are still open (read-only)
 *   save_scholarship         store a scholarship the agent found on the web, with its rules
 *   record_emailed           remember which scholarships were emailed, so we never repeat them
 *
 * The same server is used two ways (see CLAUDE.md, "Why MCP runs in-process"):
 *   1. In-process by the agent, over an in-memory MCP transport (lib/mcp-client.ts). No subprocess,
 *      no second deployment: this is what makes it work on Vercel serverless functions.
 *   2. Over Streamable HTTP at /api/mcp, so Claude Desktop, Cursor or any MCP client can use it too.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getSavedScholarships, getStudent, recordEmailed, saveScholarship } from "./students";

const rulesShape = z.object({
  max_family_income: z.number().int().nullish().describe("rupees per year"),
  min_cgpa: z.number().nullish().describe("out of 10"),
  min_class12_percentile: z.number().nullish(),
  gender: z.string().nullish().describe('"female" or "male"'),
  categories: z.array(z.string()).nullish().describe('e.g. ["BC","MBC"]'),
  states: z.array(z.string()).nullish().describe('e.g. ["Tamil Nadu"]'),
  years: z.array(z.number().int()).nullish().describe("years of study allowed"),
  first_graduate_only: z.boolean().optional(),
  govt_school_only: z.boolean().optional(),
  disability_only: z.boolean().optional(),
  orphan_only: z.boolean().optional(),
});

const json = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data) }] });

export function createStudentsServer(): McpServer {
  const server = new McpServer(
    { name: "students-db", version: "1.0.0" },
    { instructions: "College student records (MongoDB). Look students up by admission number." },
  );

  server.registerTool(
    "get_student",
    {
      description:
        "Get one student's profile (course, year, CGPA, family income, category, state, gender...) " +
        "and the scholarships they were already emailed. Admission number looks like 23CSE001.",
      inputSchema: { admission_no: z.string() },
      annotations: { readOnlyHint: true },
    },
    async ({ admission_no }) => json(await getStudent(admission_no)),
  );

  server.registerTool(
    "get_saved_scholarships",
    {
      description:
        "Scholarships found on trusted sites in earlier web searches, with their rules, that are still open " +
        "(last date today or later, or no fixed last date). Check them with check_eligibility like any other.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => json(await getSavedScholarships()),
  );

  server.registerTool(
    "save_scholarship",
    {
      description:
        "Save a scholarship you found with search_web, so the next run finds it without searching again.",
      inputSchema: {
        name: z.string(),
        link: z.string().describe("the trusted page it was found on"),
        amount: z.string(),
        deadline: z.string().describe("YYYY-MM-DD, empty if the page gives none"),
        rules: rulesShape,
        found_by_query: z.string().describe("the search query that found it"),
      },
    },
    async (args) => json(await saveScholarship(args as Parameters<typeof saveScholarship>[0])),
  );

  server.registerTool(
    "record_emailed",
    {
      description: "Save the scholarships we just emailed this student (call it after send_email).",
      inputSchema: {
        admission_no: z.string(),
        scholarships: z.array(z.object({ name: z.string(), link: z.string(), deadline: z.string() })),
      },
    },
    async ({ admission_no, scholarships }) => json(await recordEmailed(admission_no, scholarships)),
  );

  return server;
}
