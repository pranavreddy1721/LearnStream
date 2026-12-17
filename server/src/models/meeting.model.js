import mongoose from "mongoose";

export const MEETING_STATUS = {
  ACTIVE: "active",
  ENDED: "ended",
};

export const MEETING_ROLES = {
  HOST: "host",
  COHOST: "cohost",
  PARTICIPANT: "participant",
};

export const DEFAULT_MEETING_PERMISSIONS = {
  allowAudio: true,
  allowVideo: true,
  allowScreenShare: true,
  allowChat: true,
};

const participantPermissionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    canAudio: {
      type: Boolean,
      default: null,
    },
    canVideo: {
      type: Boolean,
      default: null,
    },
    canScreenShare: {
      type: Boolean,
      default: null,
    },
    canChat: {
      type: Boolean,
      default: null,
    },
  },
  { _id: false }
);

const chatMessageSchema = new mongoose.Schema(
  {
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    senderName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    senderRole: {
      type: String,
      enum: Object.values(MEETING_ROLES),
      default: MEETING_ROLES.PARTICIPANT,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    sentAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const meetingSchema = new mongoose.Schema(
  {
    meetingId: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, "Meeting title is required"],
      trim: true,
      minlength: [3, "Meeting title must be at least 3 characters"],
      maxlength: [120, "Meeting title must not exceed 120 characters"],
    },
    hostId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    coHostIds: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: "User",
      default: [],
    },
    status: {
      type: String,
      enum: Object.values(MEETING_STATUS),
      default: MEETING_STATUS.ACTIVE,
      index: true,
    },
    isLocked: {
      type: Boolean,
      default: false,
    },
    maxParticipants: {
      type: Number,
      default: 6,
      min: 2,
      max: 8,
    },
    permissions: {
      allowAudio: {
        type: Boolean,
        default: true,
      },
      allowVideo: {
        type: Boolean,
        default: true,
      },
      allowScreenShare: {
        type: Boolean,
        default: true,
      },
      allowChat: {
        type: Boolean,
        default: true,
      },
    },
    participantPermissions: {
      type: [participantPermissionSchema],
      default: [],
    },
    removedUserIds: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: "User",
      default: [],
    },
    participantHistoryIds: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: "User",
      default: [],
    },
    chatMessages: {
      type: [chatMessageSchema],
      default: [],
    },
    startedAt: {
      type: Date,
      default: Date.now,
    },
    endedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

export const Meeting = mongoose.model("Meeting", meetingSchema);
