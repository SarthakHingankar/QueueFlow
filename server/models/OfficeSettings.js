import mongoose from "mongoose";

const officeSettingsSchema = new mongoose.Schema({
    _id: {
        type: String,
        default: "office",
        enum: ["office"]
    },
    officeName: {
        type: String,
        required: true,
        trim: true,
        default: "Citizen Service Centre"
    },
    acceptingTokens: {
        type: Boolean,
        default: true
    },
    lastTokenSequence: {
        type: Number,
        default: 0,
        min: 0,
        validate: Number.isSafeInteger
    }
});

export default mongoose.model(
    "OfficeSettings",
    officeSettingsSchema
);