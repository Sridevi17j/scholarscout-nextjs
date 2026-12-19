// MongoDB connection, reused across requests (and across warm serverless invocations on Vercel).
import { MongoClient, type Db } from "mongodb";

const globalForMongo = globalThis as unknown as { _mongo?: Promise<MongoClient> };

export const DB_NAME = process.env.MONGODB_DB || "scholarscout";

export function hasDb(): boolean {
  return Boolean(process.env.MONGODB_URI);
}

export async function getDb(): Promise<Db> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set. Add it to .env.local (or Vercel env vars).");
  if (!globalForMongo._mongo) {
    globalForMongo._mongo = new MongoClient(uri, {
      serverSelectionTimeoutMS: 10000,
      maxPoolSize: 5, // small pool: each serverless instance keeps its own
    })
      .connect()
      .catch((e) => {
        globalForMongo._mongo = undefined; // retry on the next request
        throw e;
      });
  }
  return (await globalForMongo._mongo).db(DB_NAME);
}

// Collection names
export const STUDENTS = "students";
export const SCHOLARSHIPS = "scholarships";
export const EMAILS = "scholarship_emails";
