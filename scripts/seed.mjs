/**
 * Load the 15 demo students and 6 real scholarships into MongoDB (all names and emails are made up).
 *
 *   npm run seed                              wipes and refills students, scholarships, scholarship_emails
 *   npm run seed -- --my-email you@gmail.com  23CSE001 (Priya) now emails you
 *   npm run seed -- --reset-memory            forget what was emailed, so the demo email goes out again
 *
 * Reads MONGODB_URI and MONGODB_DB from .env.local.
 */
import { readFileSync } from "node:fs";
import { MongoClient } from "mongodb";

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error("MONGODB_URI is not set. Put it in .env.local first.");
  process.exit(1);
}
const dbName = process.env.MONGODB_DB || "scholarscout";
const args = process.argv.slice(2);
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
await client.connect();
const db = client.db(dbName);

try {
  if (args.includes("--my-email")) {
    const email = args[args.indexOf("--my-email") + 1];
    if (!email?.includes("@")) throw new Error("Usage: npm run seed -- --my-email you@gmail.com");
    await db.collection("students").updateOne({ admission_no: "23CSE001" }, { $set: { email } });
    console.log(`23CSE001 (Priya) will now email ${email}`);
  } else if (args.includes("--reset-memory")) {
    const { deletedCount } = await db.collection("scholarship_emails").deleteMany({});
    console.log(`Forgot ${deletedCount} sent scholarships. Every student will get a fresh email next run.`);
  } else {
    const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), "utf-8"));
    for (const c of ["students", "scholarships", "scholarship_emails"]) await db.collection(c).drop().catch(() => {});
    await db.collection("students").insertMany(read("students.json"));
    await db.collection("scholarships").insertMany(read("scholarships.json"));
    await db.collection("students").createIndex({ admission_no: 1 }, { unique: true });
    await db.collection("scholarship_emails").createIndex({ admission_no: 1 });
    console.log(
      `Loaded ${await db.collection("students").countDocuments()} students and ` +
        `${await db.collection("scholarships").countDocuments()} scholarships into ${dbName}`,
    );
  }
} finally {
  await client.close();
}
