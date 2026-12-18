import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { connectDB } from "./db.js";
import Service from "./models/Service.js";
import Counter from "./models/Counter.js";
import Token from "./models/Token.js";
import OfficeSettings from "./models/OfficeSettings.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors({
    origin: "http://localhost:5173"
}));

app.use(express.json());

app.get("/api/health", (req, res) => {
    const connected = mongoose.connection.readyState === 1;

    res.status(connected ? 200 : 503).json({
        status: connected ? "ok" : "unavailable",
        database: connected ? "connected" : "disconnected"
    });
});

async function startServer() {
    try {
        await connectDB();

        await Promise.all([
            Service.init(),
            Counter.init(),
            Token.init(),
            OfficeSettings.init()
        ]);

        console.log("Database models and indexes initialized");

        app.listen(PORT, "127.0.0.1", () => {
            console.log(`Server running on http://localhost:${PORT}`);
        });
    } catch (error) {
        console.error("Startup failed:", error.message);
        process.exit(1);
    }
}

startServer();