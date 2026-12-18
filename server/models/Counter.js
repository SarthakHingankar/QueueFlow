import mongoose from "mongoose";

const counterSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            unique: true,
            trim: true
        },
        supportedServices: {
            type: [
                {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: "Service"
                }
            ],
            validate: {
                validator: (services) =>
                    services.length > 0 &&
                    new Set(services.map(String)).size === services.length,
                message: "Counter must support at least one service without duplicates"
            }
        },
        isActive: {
            type: Boolean,
            default: true
        }
    },
    { timestamps: true }
);

export default mongoose.model("Counter", counterSchema);