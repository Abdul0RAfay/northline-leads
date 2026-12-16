import mongoose from "mongoose";

type Cache = {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
};

const globalCache = globalThis as unknown as { __northlineMongoose?: Cache };

function cache(): Cache {
  if (!globalCache.__northlineMongoose) {
    globalCache.__northlineMongoose = { conn: null, promise: null };
  }
  return globalCache.__northlineMongoose;
}

/**
 * Reuse one Mongoose client across warm serverless invocations.
 *
 * Assumed host: a small Vercel-style function, a handful of staff plus the
 * public form, sharing an Atlas cluster with other apps. Each instance keeps
 * its own pool, so the pool stays small and idle connections are released
 * (minPoolSize 0). Raise maxPoolSize only if ConnectionCheckOutFailed shows
 * up and the cluster still has connection headroom.
 */
export async function connectDB(): Promise<typeof mongoose> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI is not set");
  }
  const slot = cache();
  if (slot.conn) return slot.conn;
  if (!slot.promise) {
    slot.promise = mongoose
      .connect(uri, {
        dbName: process.env.MONGODB_DB || "northline",
        maxPoolSize: 5,
        minPoolSize: 0,
        maxIdleTimeMS: 20_000,
        serverSelectionTimeoutMS: 8_000,
        connectTimeoutMS: 8_000,
        socketTimeoutMS: 20_000,
      })
      .then((connection) => {
        slot.conn = connection;
        return connection;
      })
      .catch((error: unknown) => {
        slot.promise = null;
        slot.conn = null;
        throw error;
      });
  }
  return slot.promise;
}
