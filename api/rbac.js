/**
 * Vercel Serverless Function entrypoint for /api/v1/*
 * - Uses MongoDB + Mongoose backend (`Assignment 08 - Backend/backend/app.js`)
 *   whenever MONGODB_URI is configured in Vercel Environment Variables.
 * - Falls back to spec-identical in-memory store (`api/_rbac_memory.js`)
 *   when MONGODB_URI is not configured so the hosted demo works out of the box.
 */
const mongoose = require("mongoose");
const createMongoApp = require("../Assignment 08 - Backend/backend/app");
const Permission = require("../Assignment 08 - Backend/backend/models/Permission");
const { seedDatabase } = require("../Assignment 08 - Backend/backend/seed");
const createMemoryApp = require("./_rbac_memory");

let cachedApp = null;
let mongoReadyPromise = null;

async function ensureMongo() {
  if (!mongoReadyPromise) {
    mongoReadyPromise = (async () => {
      if (mongoose.connection.readyState !== 1) {
        await mongoose.connect(process.env.MONGODB_URI);
      }
      const permCount = await Permission.countDocuments();
      if (permCount === 0) {
        await seedDatabase();
      }
    })();
  }
  await mongoReadyPromise;
}

module.exports = async function handler(req, res) {
  if (process.env.MONGODB_URI) {
    if (!process.env.JWT_SECRET) {
      process.env.JWT_SECRET = "it4409-mordekaiser-rbac-default-secret-2026";
    }
    if (!process.env.CORS_ORIGINS) {
      process.env.CORS_ORIGINS =
        "https://mordekaiser-io-vn.vercel.app,https://mordekaiser.io.vn,http://127.0.0.1:5500,http://localhost:5500";
    }
    await ensureMongo();
    if (!cachedApp) cachedApp = createMongoApp();
    return cachedApp(req, res);
  }

  if (!cachedApp) cachedApp = createMemoryApp();
  return cachedApp(req, res);
};
