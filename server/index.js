import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import mongoose from "mongoose";

import { connectDB } from "./db.js";

import Service from "./models/Service.js";
import Counter from "./models/Counter.js";
import Token from "./models/Token.js";
import OfficeSettings from "./models/OfficeSettings.js";

import serviceRoutes from "./routes/services.js";
import tokenRoutes from "./routes/tokens.js";
import counterRoutes from "./routes/counters.js";
import queueRoutes from "./routes/queue.js";
import officeRoutes from "./routes/office.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(
    cors({
        origin: "http://localhost:5173"
    })
);

app.use(express.json());

// Health check
app.get("/api/health", (req, res) => {
    const connected = mongoose.connection.readyState === 1;

    res.status(connected ? 200 : 503).json({
        status: connected ? "ok" : "unavailable",
        database: connected ? "connected" : "disconnected"
    });
});

// API routes
app.use("/api/services", serviceRoutes);
app.use("/api/tokens", tokenRoutes);
app.use("/api/counters", counterRoutes);
app.use("/api/queue", queueRoutes);
app.use("/api/office", officeRoutes);

// Handle unknown routes
app.use((req, res) => {
    res.status(404).json({
        message: "Route not found"
    });
});

// Centralized error handler
app.use((error, req, res, next) => {
    if (res.headersSent) {
        return next(error);
    }

    if (error.name === "ValidationError") {
        return res.status(400).json({
            message: error.message
        });
    }

    if (error.name === "CastError") {
        return res.status(400).json({
            message: "Invalid resource identifier"
        });
    }

    if (error.code === 11000) {
        return res.status(409).json({
            message: "Resource conflicts with existing data"
        });
    }

    const status =
        Number.isInteger(error.status) &&
            error.status >= 400 &&
            error.status <= 599
            ? error.status
            : 500;

    if (status >= 500) {
        console.error(error);
    }

    res.status(status).json({
        message:
            status === 500
                ? "Internal server error"
                : error.message
    });
});

// Start server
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
            console.log(
                `Server running at http://localhost:${PORT}`
            );
        });
    } catch (error) {
        console.error("Server startup failed:", error);
        process.exit(1);
    }
}

startServer();