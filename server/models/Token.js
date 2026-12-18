import mongoose from "mongoose";

const tokenSchema = new mongoose.Schema(
    {
        tokenNumber: {
            type: String,
            required: true,
            unique: true
        },
        sequenceNumber: {
            type: Number,
            required: true,
            unique: true,
            min: 1,
            validate: Number.isSafeInteger
        },
        trackingKeyHash: {
            type: String,
            required: true,
            select: false
        },
        serviceId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Service",
            required: true
        },
        counterId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Counter",
            default: null
        },
        status: {
            type: String,
            required: true,
            enum: [
                "WAITING",
                "CALLED",
                "SERVING",
                "COMPLETED",
                "CANCELLED",
                "NO_SHOW"
            ],
            default: "WAITING"
        },
        calledAt: {
            type: Date,
            default: null
        },
        startedAt: {
            type: Date,
            default: null
        },
        completedAt: {
            type: Date,
            default: null
        },
        cancelledAt: {
            type: Date,
            default: null
        },
        noShowAt: {
            type: Date,
            default: null
        }
    },
    { timestamps: true }
);

tokenSchema.index({
    status: 1,
    sequenceNumber: 1
});

tokenSchema.index({
    status: 1,
    serviceId: 1,
    sequenceNumber: 1
});

tokenSchema.index(
    { counterId: 1 },
    {
        unique: true,
        partialFilterExpression: {
            counterId: { $type: "objectId" },
            status: { $in: ["CALLED", "SERVING"] }
        }
    }
);

export default mongoose.model("Token", tokenSchema);