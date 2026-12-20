import express from "express";
import { z } from "zod";

import OfficeSettings from "../models/OfficeSettings.js";

const router = express.Router();

const updateOfficeSchema = z.strictObject({
    officeName: z.string().trim().min(1).max(120).optional(),
    acceptingTokens: z.boolean().optional()
}).refine(
    (data) => Object.keys(data).length > 0,
    { message: "At least one field is required" }
);

function formatOffice(office) {
    return {
        officeName: office.officeName,
        acceptingTokens: office.acceptingTokens
    };
}

router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

router.get("/", async (req, res, next) => {
    try {
        const office = await OfficeSettings
            .findById("office")
            .lean();

        if (!office) {
            return res.status(503).json({
                message: "Office configuration is missing"
            });
        }

        res.json({
            office: formatOffice(office)
        });
    } catch (error) {
        next(error);
    }
});

router.patch("/", async (req, res, next) => {
    try {
        const parsed = updateOfficeSchema.safeParse(req.body);

        if (!parsed.success) {
            return res.status(400).json({
                message: parsed.error.issues[0].message
            });
        }

        const office = await OfficeSettings.findByIdAndUpdate(
            "office",
            { $set: parsed.data },
            {
                returnDocument: "after",
                runValidators: true
            }
        );

        if (!office) {
            return res.status(503).json({
                message: "Office configuration is missing"
            });
        }

        res.json({
            office: formatOffice(office)
        });
    } catch (error) {
        next(error);
    }
});

export default router;