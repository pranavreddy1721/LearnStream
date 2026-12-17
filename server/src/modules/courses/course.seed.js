import { Course } from "../../models/course.model.js";
import { Lesson } from "../../models/lesson.model.js";

const SAMPLE_SUBTITLES = [
  { lang: "en", label: "English", assetKey: "sample-en.vtt" },
  { lang: "es", label: "Español", assetKey: "sample-es.vtt" },
];

const SAMPLE_COURSES = [
  {
    title: "Full-Stack MERN Architecture",
    slug: "full-stack-mern-architecture",
    subtitle: "Build modular, production-ready web apps with MongoDB, Express, React, and Node.js.",
    description:
      "Learn how to structure scalable MERN applications with clean separation of concerns, secure authentication flows, validated REST APIs, and responsive React interfaces. Note: Lessons currently include sample test video assets.",
    category: "Web Development",
    level: "intermediate",
    requiredPlan: "free",
    thumbnailUrl: "/thumbnails/mern-architecture.svg",
    instructor: {
      name: "Ananya Verma",
      title: "Principal Full-Stack Engineer",
      bio: "Architects high-traffic JavaScript platforms and mentors engineering teams on clean backend and frontend design.",
    },
    lessons: [
      {
        title: "Monorepo Folder Architecture & Boundaries",
        slug: "monorepo-folder-architecture",
        description:
          "How to organize feature modules, shared UI components, and backend domain services so your codebase scales cleanly.",
        order: 1,
        durationSeconds: 18,
        videoAssetKey: "sample-mern-intro.mp4",
        subtitles: SAMPLE_SUBTITLES,
      },
      {
        title: "Express Middleware & Error Pipelines",
        slug: "express-middleware-error-pipelines",
        description:
          "Centralizing validation, authentication guards, and consistent JSON error responses across Express v5 routes.",
        order: 2,
        durationSeconds: 20,
        videoAssetKey: "sample-api-design.mp4",
        subtitles: SAMPLE_SUBTITLES,
      },
      {
        title: "React Context, Protected Routes & Refresh Flows",
        slug: "react-context-protected-routes",
        description:
          "Managing authenticated state cleanly in memory with HttpOnly cookie refresh interceptors and route guards.",
        order: 3,
        durationSeconds: 16,
        videoAssetKey: "sample-react-state.mp4",
        subtitles: SAMPLE_SUBTITLES,
      },
      {
        title: "HTTP Byte-Range Video Streaming in Node.js",
        slug: "http-byte-range-streaming",
        description:
          "Handling Range headers, 206 Partial Content responses, and stream cleanup when users seek or switch lessons.",
        order: 4,
        durationSeconds: 18,
        videoAssetKey: "sample-mern-intro.mp4",
        subtitles: SAMPLE_SUBTITLES,
      },
    ],
  },
  {
    title: "Production Node.js & REST API Design",
    slug: "production-nodejs-rest-api-design",
    subtitle: "Design resilient, validated, and observable Express APIs ready for real workloads.",
    description:
      "Master schema validation with Zod, defensive API error handling, rate limiting, security headers, and automated integration testing with Node's built-in test runner. Note: Lessons currently include sample test video assets.",
    category: "Backend Engineering",
    level: "intermediate",
    requiredPlan: "silver",
    thumbnailUrl: "/thumbnails/nodejs-api-design.svg",
    instructor: {
      name: "Rohan Kulkarni",
      title: "Staff Backend Architect",
      bio: "Specializes in Node.js runtime reliability, API security, and distributed service observability.",
    },
    lessons: [
      {
        title: "Environment Validation & Fail-Fast Bootstrapping",
        slug: "environment-validation-bootstrapping",
        description:
          "Using Zod schemas to catch missing secrets or invalid ports before your HTTP server starts accepting traffic.",
        order: 1,
        durationSeconds: 20,
        videoAssetKey: "sample-api-design.mp4",
        subtitles: SAMPLE_SUBTITLES,
      },
      {
        title: "Request Validation & Idempotent Endpoints",
        slug: "request-validation-idempotency",
        description:
          "Sanitizing query parameters and payloads while protecting mutating routes against duplicate writes.",
        order: 2,
        durationSeconds: 18,
        videoAssetKey: "sample-mern-intro.mp4",
        subtitles: SAMPLE_SUBTITLES,
      },
      {
        title: "Integration Testing Express & MongoDB",
        slug: "integration-testing-express-mongodb",
        description:
          "Writing fast, isolated HTTP integration tests without mocks hiding real routing or serialization bugs.",
        order: 3,
        durationSeconds: 16,
        videoAssetKey: "sample-react-state.mp4",
        subtitles: SAMPLE_SUBTITLES,
      },
    ],
  },
  {
    title: "MongoDB Schema Modeling & Indexing",
    slug: "mongodb-schema-modeling-indexing",
    subtitle: "Model relationships, compound indexes, and TTL policies effectively with Mongoose.",
    description:
      "Understand when to embed vs. reference documents, design compound indexes for real query patterns, and use atomic updates to prevent race conditions. Note: Lessons currently include sample test video assets.",
    category: "Databases",
    level: "beginner",
    requiredPlan: "bronze",
    thumbnailUrl: "/thumbnails/mongodb-modeling.svg",
    instructor: {
      name: "Meera Nair",
      title: "Database Engineering Lead",
      bio: "Focuses on MongoDB query optimization, schema evolution, and high-throughput data modeling.",
    },
    lessons: [
      {
        title: "Embedding vs. Referencing in Mongoose",
        slug: "embedding-vs-referencing",
        description:
          "Choosing between subdocuments and normalized collections for courses, lessons, and per-user progress.",
        order: 1,
        durationSeconds: 16,
        videoAssetKey: "sample-react-state.mp4",
        subtitles: SAMPLE_SUBTITLES,
      },
      {
        title: "Compound & Unique Indexes in Practice",
        slug: "compound-unique-indexes",
        description:
          "Enforcing unique lesson ordering and user-course progress pairs directly at the database layer.",
        order: 2,
        durationSeconds: 20,
        videoAssetKey: "sample-api-design.mp4",
        subtitles: SAMPLE_SUBTITLES,
      },
      {
        title: "Atomic Updates & Concurrency Safety",
        slug: "atomic-updates-concurrency",
        description:
          "Preventing race conditions during token verification and progress tracking using atomic MongoDB operators.",
        order: 3,
        durationSeconds: 18,
        videoAssetKey: "sample-mern-intro.mp4",
        subtitles: SAMPLE_SUBTITLES,
      },
    ],
  },
];

export async function seedSampleCourses() {
  const existingCount = await Course.countDocuments();
  if (existingCount > 0) {
    await Promise.all(
      SAMPLE_COURSES.map((courseInput) =>
        Course.updateOne(
          { slug: courseInput.slug, requiredPlan: { $ne: courseInput.requiredPlan } },
          { $set: { requiredPlan: courseInput.requiredPlan } }
        )
      )
    );
    return { seeded: false, coursesCount: existingCount };
  }

  for (const courseInput of SAMPLE_COURSES) {
    const { lessons, ...courseFields } = courseInput;
    const totalDurationSeconds = lessons.reduce((sum, item) => sum + item.durationSeconds, 0);

    const course = await Course.create({
      ...courseFields,
      lessonsCount: lessons.length,
      totalDurationSeconds,
      isPublished: true,
    });

    await Lesson.insertMany(
      lessons.map((lesson) => ({
        ...lesson,
        courseId: course._id,
        isSampleAsset: true,
      }))
    );
  }

  return { seeded: true, coursesCount: SAMPLE_COURSES.length };
}
