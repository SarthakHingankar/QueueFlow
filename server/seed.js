import "dotenv/config";
import mongoose from "mongoose";

import { connectDB } from "./db.js";
import Service from "./models/Service.js";
import Counter from "./models/Counter.js";
import OfficeSettings from "./models/OfficeSettings.js";

const services = [
    {
        name: "Income Certificate Assistance",
        code: "INC",
        description: "Assistance with income certificate applications.",
        defaultDuration: 600
    },
    {
        name: "Domicile Certificate Assistance",
        code: "DOM",
        description: "Assistance with domicile certificate applications.",
        defaultDuration: 720
    },
    {
        name: "Caste Certificate Assistance",
        code: "CST",
        description: "Assistance with caste certificate applications.",
        defaultDuration: 900
    },
    {
        name: "Document Verification",
        code: "VER",
        description: "Verification of application documents.",
        defaultDuration: 480
    },
    {
        name: "Application Inquiry",
        code: "INQ",
        description: "Inquiries about existing applications.",
        defaultDuration: 180
    },
    {
        name: "General Assistance",
        code: "GEN",
        description: "General guidance and citizen assistance.",
        defaultDuration: 300
    }
];

const counters = [
    {
        name: "Counter 1",
        serviceCodes: ["INC", "DOM"]
    },
    {
        name: "Counter 2",
        serviceCodes: ["INC", "DOM", "CST"]
    },
    {
        name: "Counter 3",
        serviceCodes: ["VER"]
    },
    {
        name: "Counter 4",
        serviceCodes: ["INQ", "GEN"]
    },
    {
        name: "Counter 5",
        serviceCodes: ["INC", "DOM", "CST", "VER", "INQ", "GEN"]
    }
];

async function seed() {
    try {
        await connectDB();

        // Ensure database indexes are initialized.
        await Promise.all([
            Service.init(),
            Counter.init(),
            OfficeSettings.init()
        ]);

        const serviceIds = new Map();

        // Seed services without overwriting existing records.
        for (const service of services) {
            const now = new Date();

            const document = await Service.findOneAndUpdate(
                { code: service.code },
                {
                    $setOnInsert: {
                        ...service,
                        isActive: true,
                        createdAt: now,
                        updatedAt: now
                    }
                },
                {
                    upsert: true,
                    returnDocument: "after",
                    runValidators: true,
                    timestamps: false
                }
            );

            serviceIds.set(service.code, document._id);
        }

        console.log("Services initialized");

        // Seed counters with their supported service references.
        for (const counter of counters) {
            const supportedServices = counter.serviceCodes.map(
                (code) => {
                    const serviceId = serviceIds.get(code);

                    if (!serviceId) {
                        throw new Error(`Unknown service code: ${code}`);
                    }

                    return serviceId;
                }
            );

            const now = new Date();

            await Counter.findOneAndUpdate(
                { name: counter.name },
                {
                    $setOnInsert: {
                        name: counter.name,
                        supportedServices,
                        isActive: true,
                        createdAt: now,
                        updatedAt: now
                    }
                },
                {
                    upsert: true,
                    returnDocument: "after",
                    runValidators: true,
                    timestamps: false
                }
            );
        }

        console.log("Counters initialized");

        // Initialize office settings without resetting the sequence.
        await OfficeSettings.findOneAndUpdate(
            { _id: "office" },
            {
                $setOnInsert: {
                    officeName: "Citizen Service Centre",
                    acceptingTokens: true,
                    lastTokenSequence: 0
                }
            },
            {
                upsert: true,
                returnDocument: "after",
                runValidators: true
            }
        );

        console.log("Office settings initialized");
        console.log("Database seeding completed successfully");
    } catch (error) {
        console.error("Database seeding failed:", error);
        process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
    }
}

seed();