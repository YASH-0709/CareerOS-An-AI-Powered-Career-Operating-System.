import "dotenv/config";
import crypto from "crypto";
import http from "http";
import path from "path";
import express from "express";
import type { Request, Response, NextFunction } from "express";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type, type Content } from "@google/genai";
import db from "./src/db.ts";
import {
  deleteUserWorkspaceItem,
  getOrCreateSqlUser,
  listUserWorkspaceItems,
  saveUserWorkspaceItem,
} from "./src/db/users.ts";
import { adminAuth } from "./src/lib/firebase-admin.ts";
import {
  requireFirebaseAuth,
  type FirebaseAuthRequest,
} from "./src/middleware/auth.ts";
import { attachLiveWebSockets } from "./src/server/liveWs.ts";

interface AuthedRequest extends Request {
  userId?: number;
}

interface UserRow {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  created_at: string;
}

interface ProfileRow {
  user_id: number;
  headline: string;
  degree: string;
  institution: string;
  skills: string;
  skill_proficiencies?: string;
  skill_evidence?: string;
  interests: string;
  bio: string;
  location: string;
  updated_at: string;
}

interface TaskRow {
  id: number;
  user_id: number;
  title: string;
  category: string;
  due_date: string;
  status: string;
  created_at: string;
  completed_at: string;
}

interface ProjectRow {
  id: number;
  user_id: number;
  title: string;
  description: string;
  tech_stack: string;
  link: string;
  status: string;
  created_at: string;
}

interface OpportunityRow {
  id: number;
  user_id: number;
  title: string;
  organization: string;
  type: string;
  deadline: string;
  link: string;
  status: string;
}

interface LearningRow {
  id: number;
  user_id: number;
  title: string;
  provider: string;
  progress: number;
  url: string;
}

interface LearningHistoryRow {
  id: number;
  user_id: number;
  learning_id: number | null;
  course_title: string;
  progress: number;
  avg_progress: number;
  skill_proficiency: number;
  recorded_at: string;
}

interface ConversationRow {
  id: number;
  user_id: number;
  role: string;
  content: string;
  created_at: string;
}

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7;

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, "hex");
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

function signToken(userId: number): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, exp: Date.now() + TOKEN_TTL_MS }),
    "utf8"
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifyToken(token: string): number | null {
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!payload || !sig) return null;

  const expected = crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      uid?: unknown;
      exp?: unknown;
    };
    if (typeof parsed.uid !== "number" || typeof parsed.exp !== "number") return null;
    if (parsed.exp < Date.now()) return null;
    return parsed.uid;
  } catch {
    return null;
  }
}

function safeString(v: unknown, maxLen = 500): string {
  if (typeof v !== "string") return "";
  return v.trim().slice(0, maxLen);
}

function safeHttpUrl(v: unknown): string {
  const raw = safeString(v, 500);
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return "";
  } catch {
    return "";
  }
}

function parseJsonArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function parseSkillProficiencies(raw: string | null | undefined): Record<string, number> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed)) {
      const cleanKey = safeString(key, 60);
      const num = Number(value);
      if (cleanKey && Number.isFinite(num)) {
        result[cleanKey] = Math.min(100, Math.max(0, Math.round(num)));
      }
    }
    return result;
  } catch {
    return {};
  }
}

interface SanitizedEvidenceItem {
  id: string;
  title: string;
  url: string;
  kind: "project" | "certification";
}

function sanitizeEvidenceList(rawList: unknown): SanitizedEvidenceItem[] {
  if (!Array.isArray(rawList)) return [];
  const items: SanitizedEvidenceItem[] = [];
  for (const entry of rawList) {
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;
    const title = safeString(rec.title, 140);
    const url = safeHttpUrl(rec.url);
    const kind = rec.kind === "certification" ? "certification" : "project";
    const id = safeString(rec.id, 60) || crypto.randomUUID();
    if (title && url) {
      items.push({ id, title, url, kind });
    }
    if (items.length >= 6) break;
  }
  return items;
}

function parseSkillEvidence(
  raw: string | null | undefined
): Record<string, SanitizedEvidenceItem[]> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: Record<string, SanitizedEvidenceItem[]> = {};
    for (const [key, value] of Object.entries(parsed)) {
      const cleanKey = safeString(key, 60);
      if (!cleanKey) continue;
      const items = sanitizeEvidenceList(value);
      if (items.length > 0) {
        result[cleanKey] = items;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function formatProfile(row: ProfileRow | undefined) {
  if (!row) {
    return {
      headline: "",
      degree: "",
      institution: "",
      skills: [] as string[],
      skillProficiencies: {} as Record<string, number>,
      skillEvidence: {} as Record<string, SanitizedEvidenceItem[]>,
      interests: [] as string[],
      bio: "",
      location: "",
    };
  }
  return {
    headline: row.headline || "",
    degree: row.degree || "",
    institution: row.institution || "",
    skills: parseJsonArray(row.skills),
    skillProficiencies: parseSkillProficiencies(row.skill_proficiencies),
    skillEvidence: parseSkillEvidence(row.skill_evidence),
    interests: parseJsonArray(row.interests),
    bio: row.bio || "",
    location: row.location || "",
  };
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) {
    res.status(401).json({ error: "Please sign in to access your workspace." });
    return;
  }
  const token = header.slice(7).trim();
  const userId = verifyToken(token);
  if (!userId) {
    res.status(401).json({ error: "Your session has expired. Please sign in again." });
    return;
  }
  const exists = db.prepare("SELECT id FROM users WHERE id = ?").get(userId) as { id: number } | undefined;
  if (!exists) {
    res.status(401).json({ error: "Account not found. Please sign in again." });
    return;
  }
  req.userId = userId;
  next();
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in server environment secrets.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

let cachedDecisionsClient: GoogleGenAI | null = null;
function getDecisionsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in server environment secrets.");
  }
  if (!cachedDecisionsClient) {
    cachedDecisionsClient = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedDecisionsClient;
}

function buildUserContext(userId: number) {
  const user = db.prepare("SELECT id, name, email FROM users WHERE id = ?").get(userId) as
    | { id: number; name: string; email: string }
    | undefined;
  const profileRow = db.prepare("SELECT * FROM profiles WHERE user_id = ?").get(userId) as
    | ProfileRow
    | undefined;
  const tasks = db
    .prepare("SELECT id, title, category, due_date, status FROM tasks WHERE user_id = ? ORDER BY id DESC LIMIT 20")
    .all(userId) as Partial<TaskRow>[];
  const projects = db
    .prepare("SELECT id, title, description, tech_stack, status FROM projects WHERE user_id = ? ORDER BY id DESC LIMIT 15")
    .all(userId) as Partial<ProjectRow>[];
  const learning = db
    .prepare("SELECT id, title, provider, progress FROM learning WHERE user_id = ? ORDER BY id DESC LIMIT 15")
    .all(userId) as Partial<LearningRow>[];
  const opportunities = db
    .prepare("SELECT id, title, organization, type, deadline, status FROM opportunities WHERE user_id = ? ORDER BY id DESC LIMIT 15")
    .all(userId) as Partial<OpportunityRow>[];

  const profile = formatProfile(profileRow);
  return {
    studentName: user?.name || "Student",
    profile,
    roadmapTasks: tasks,
    projects,
    learningPaths: learning,
    opportunities,
  };
}

function seedStarterWorkspace(userId: number) {
  db.prepare(
    `UPDATE profiles SET headline = ?, degree = ?, institution = ?, skills = ?, skill_proficiencies = ?, skill_evidence = ?, interests = ?, bio = ?, location = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`
  ).run(
    "Computer Science Sophomore · Full-Stack & Applied AI Builder",
    "B.Tech Computer Science",
    "State Institute of Technology",
    JSON.stringify(["Python", "TypeScript", "React", "SQL", "Git"]),
    JSON.stringify({ Python: 85, TypeScript: 80, React: 78, SQL: 72, Git: 84 }),
    JSON.stringify({
      Python: [
        {
          id: "seed-py-cert",
          title: "CS50 Web Programming with Python & JS",
          url: "https://cs50.harvard.edu/web/",
          kind: "certification",
        },
      ],
      TypeScript: [
        {
          id: "seed-ts-proj",
          title: "CampusLab Equipment Scheduler Repo",
          url: "https://github.com/example/campuslab",
          kind: "project",
        },
      ],
      React: [
        {
          id: "seed-react-proj",
          title: "CampusLab Equipment Scheduler Repo",
          url: "https://github.com/example/campuslab",
          kind: "project",
        },
      ],
    }),
    JSON.stringify(["Applied AI", "Developer Tools", "Product Engineering"]),
    "Building practical software projects that solve everyday student and developer problems while preparing for summer engineering internships.",
    "Bengaluru, India",
    userId
  );

  const insertTask = db.prepare(
    "INSERT INTO tasks (user_id, title, category, due_date, status, completed_at) VALUES (?, ?, ?, ?, ?, ?)"
  );
  insertTask.run(
    userId,
    "Complete TypeScript & Express API fundamentals",
    "Learning",
    "2026-12-12",
    "Completed",
    new Date().toISOString()
  );
  insertTask.run(userId, "Ship StudyFlow live demo and write technical README", "Project", "2026-12-18", "In Progress", "");
  insertTask.run(userId, "Tailor resume bullets with quantified project outcomes", "Career", "2026-12-22", "Pending", "");
  insertTask.run(userId, "Submit application for Summer SWE Intern cohort", "Application", "2026-12-28", "Pending", "");

  const insertLearning = db.prepare(
    "INSERT INTO learning (user_id, title, provider, progress, url) VALUES (?, ?, ?, ?, ?)"
  );
  const cs50 = insertLearning.run(userId, "CS50 Web Programming with Python & JavaScript", "HarvardX", 85, "https://cs50.harvard.edu/web/");
  const ml = insertLearning.run(userId, "Applied Machine Learning Foundations", "Coursera", 45, "https://www.coursera.org/");
  const sys = insertLearning.run(userId, "System Design & SQL Indexing Patterns", "Self-study", 30, "");

  const daysAgoIso = (days: number) =>
    new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const insertHistory = db.prepare(
    "INSERT INTO learning_history (user_id, learning_id, course_title, progress, avg_progress, skill_proficiency, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  );
  insertHistory.run(userId, Number(cs50.lastInsertRowid), "CS50 Web Programming with Python & JavaScript", 25, 25, 62, daysAgoIso(35));
  insertHistory.run(userId, Number(cs50.lastInsertRowid), "CS50 Web Programming with Python & JavaScript", 55, 40, 68, daysAgoIso(26));
  insertHistory.run(userId, Number(ml.lastInsertRowid), "Applied Machine Learning Foundations", 20, 42, 71, daysAgoIso(18));
  insertHistory.run(userId, Number(cs50.lastInsertRowid), "CS50 Web Programming with Python & JavaScript", 85, 53, 75, daysAgoIso(11));
  insertHistory.run(userId, Number(sys.lastInsertRowid), "System Design & SQL Indexing Patterns", 30, 45, 77, daysAgoIso(5));
  insertHistory.run(userId, Number(ml.lastInsertRowid), "Applied Machine Learning Foundations", 45, 53, 80, daysAgoIso(0));

  const insertProject = db.prepare(
    "INSERT INTO projects (user_id, title, description, tech_stack, link, status) VALUES (?, ?, ?, ?, ?, ?)"
  );
  insertProject.run(
    userId,
    "CampusLab Equipment Scheduler",
    "Full-stack booking portal reducing lab equipment conflicts for 120+ engineering students with conflict-free slot locking.",
    "React, TypeScript, SQLite, Express",
    "https://github.com/example/campuslab",
    "Completed"
  );
  insertProject.run(
    userId,
    "NotePulse Lecture Summarizer",
    "Structured study companion turning recorded seminar notes into practice flashcards and concept maps.",
    "Python, Gemini API, React",
    "",
    "In Progress"
  );

  const insertOpp = db.prepare(
    "INSERT INTO opportunities (user_id, title, organization, type, deadline, link, status) VALUES (?, ?, ?, ?, ?, ?, ?)"
  );
  insertOpp.run(userId, "Software Engineering Summer Intern", "Atlassian", "Internship", "2027-01-15", "https://www.atlassian.com/company/careers", "Saved");
  insertOpp.run(userId, "National Student Buildathon", "Devfolio Community", "Hackathon", "2026-12-30", "https://devfolio.co/", "Applied");
  insertOpp.run(userId, "Open Source Mentorship Cohort", "Linux Foundation", "Program", "2027-01-20", "https://mentorship.lfx.linuxfoundation.org/", "Interested");
}

async function startServer() {
  const app = express();
  app.use("/api/audio/transcribe", express.json({ limit: "25mb" }));
  app.use(express.json({ limit: "1mb" }));

  // --- Auth Routes ---
  app.post("/api/auth/register", (req: Request, res: Response) => {
    const name = safeString(req.body?.name, 100);
    const email = safeString(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!name || !email || !email.includes("@")) {
      res.status(400).json({ error: "Please enter a valid name and email address." });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: "Password must be between 6 and 128 characters." });
      return;
    }

    const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
    if (existing) {
      res.status(409).json({ error: "An account with this email already exists." });
      return;
    }

    const passwordHash = hashPassword(password);
    const result = db
      .prepare("INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)")
      .run(name, email, passwordHash);
    const userId = Number(result.lastInsertRowid);
    db.prepare("INSERT INTO profiles (user_id) VALUES (?)").run(userId);

    const token = signToken(userId);
    res.status(201).json({
      token,
      user: { id: userId, name, email },
    });
  });

  app.post("/api/auth/login", (req: Request, res: Response) => {
    const email = safeString(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!email || !password) {
      res.status(400).json({ error: "Email and password are required." });
      return;
    }

    const user = db
      .prepare("SELECT id, name, email, password_hash FROM users WHERE email = ?")
      .get(email) as UserRow | undefined;

    if (!user || !verifyPassword(password, user.password_hash)) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }

    const token = signToken(user.id);
    res.json({
      token,
      user: { id: user.id, name: user.name, email: user.email },
    });
  });

  app.post("/api/auth/demo", (_req: Request, res: Response) => {
    const suffix = crypto.randomBytes(4).toString("hex");
    const email = `alex.chen.${suffix}@student.careeros`;
    const name = "Alex Chen";
    const randomPassword = crypto.randomBytes(24).toString("hex");
    const passwordHash = hashPassword(randomPassword);

    const result = db
      .prepare("INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)")
      .run(name, email, passwordHash);
    const userId = Number(result.lastInsertRowid);
    db.prepare("INSERT INTO profiles (user_id) VALUES (?)").run(userId);
    seedStarterWorkspace(userId);

    const token = signToken(userId);
    res.status(201).json({
      token,
      user: { id: userId, name, email },
    });
  });

  app.post("/api/auth/firebase", async (req: Request, res: Response) => {
    const idToken = typeof req.body?.idToken === "string" ? req.body.idToken.trim() : "";
    if (!idToken) {
      res.status(400).json({ error: "Firebase ID token is required." });
      return;
    }

    try {
      const decoded = await adminAuth.verifyIdToken(idToken);
      const email = safeString(decoded.email || `${decoded.uid}@firebase.careeros`, 160).toLowerCase();
      const fallbackName = email.split("@")[0] || "Student";
      const displayName = safeString(decoded.name, 100) || fallbackName;

      let user = db
        .prepare("SELECT id, name, email FROM users WHERE email = ?")
        .get(email) as { id: number; name: string; email: string } | undefined;

      if (!user) {
        const randomPassword = crypto.randomBytes(24).toString("hex");
        const passwordHash = hashPassword(randomPassword);
        const result = db
          .prepare("INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)")
          .run(displayName, email, passwordHash);
        const newUserId = Number(result.lastInsertRowid);
        db.prepare("INSERT INTO profiles (user_id) VALUES (?)").run(newUserId);
        seedStarterWorkspace(newUserId);
        user = { id: newUserId, name: displayName, email };
      }

      const token = signToken(user.id);
      res.json({ token, user });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not verify Google sign-in token.";
      res.status(401).json({ error: msg });
    }
  });

  // --- Profile & Me ---
  app.get("/api/me", requireAuth, (req: AuthedRequest, res: Response) => {
    const user = db
      .prepare("SELECT id, name, email FROM users WHERE id = ?")
      .get(req.userId) as { id: number; name: string; email: string };
    const profileRow = db
      .prepare("SELECT * FROM profiles WHERE user_id = ?")
      .get(req.userId) as ProfileRow | undefined;
    res.json({ user, profile: formatProfile(profileRow) });
  });

  app.put("/api/profile", requireAuth, (req: AuthedRequest, res: Response) => {
    const headline = safeString(req.body?.headline, 160);
    const degree = safeString(req.body?.degree, 120);
    const institution = safeString(req.body?.institution, 160);
    const location = safeString(req.body?.location, 120);
    const bio = safeString(req.body?.bio, 1200);
    const skills = Array.isArray(req.body?.skills)
      ? req.body.skills.map((s: unknown) => safeString(s, 60)).filter(Boolean).slice(0, 30)
      : [];
    const interests = Array.isArray(req.body?.interests)
      ? req.body.interests.map((s: unknown) => safeString(s, 60)).filter(Boolean).slice(0, 30)
      : [];
    const rawProf = req.body?.skillProficiencies;
    const skillProficiencies: Record<string, number> = {};
    if (rawProf && typeof rawProf === "object" && !Array.isArray(rawProf)) {
      for (const skill of skills) {
        const val = Number((rawProf as Record<string, unknown>)[skill]);
        if (Number.isFinite(val)) {
          skillProficiencies[skill] = Math.min(100, Math.max(0, Math.round(val)));
        }
      }
    }

    const rawEvidence = req.body?.skillEvidence;
    const skillEvidence: Record<string, SanitizedEvidenceItem[]> = {};
    if (rawEvidence && typeof rawEvidence === "object" && !Array.isArray(rawEvidence)) {
      for (const skill of skills) {
        const items = sanitizeEvidenceList(
          (rawEvidence as Record<string, unknown>)[skill]
        );
        if (items.length > 0) {
          skillEvidence[skill] = items;
        }
      }
    }

    db.prepare(
      `INSERT INTO profiles (user_id, headline, degree, institution, skills, skill_proficiencies, skill_evidence, interests, bio, location, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(user_id) DO UPDATE SET
         headline = excluded.headline,
         degree = excluded.degree,
         institution = excluded.institution,
         skills = excluded.skills,
         skill_proficiencies = excluded.skill_proficiencies,
         skill_evidence = excluded.skill_evidence,
         interests = excluded.interests,
         bio = excluded.bio,
         location = excluded.location,
         updated_at = CURRENT_TIMESTAMP`
    ).run(
      req.userId,
      headline,
      degree,
      institution,
      JSON.stringify(skills),
      JSON.stringify(skillProficiencies),
      JSON.stringify(skillEvidence),
      JSON.stringify(interests),
      bio,
      location
    );

    const updated = db.prepare("SELECT * FROM profiles WHERE user_id = ?").get(req.userId) as ProfileRow;
    const formatted = formatProfile(updated);

    const skillValues = Object.values(formatted.skillProficiencies || {});
    if (skillValues.length > 0) {
      const avgSkill = Math.round(
        skillValues.reduce((sum, v) => sum + v, 0) / skillValues.length
      );
      const latestHistory = db
        .prepare("SELECT id FROM learning_history WHERE user_id = ? ORDER BY recorded_at DESC, id DESC LIMIT 1")
        .get(req.userId) as { id: number } | undefined;
      if (latestHistory) {
        db.prepare("UPDATE learning_history SET skill_proficiency = ? WHERE id = ?").run(
          avgSkill,
          latestHistory.id
        );
      }
    }

    res.json(formatted);
  });

  // --- Dashboard ---
  app.get("/api/dashboard", requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.userId!;
    const tasks = db
      .prepare("SELECT * FROM tasks WHERE user_id = ? ORDER BY id DESC")
      .all(uid) as TaskRow[];
    const projects = db
      .prepare("SELECT * FROM projects WHERE user_id = ? ORDER BY id DESC")
      .all(uid) as ProjectRow[];
    const opportunities = db
      .prepare("SELECT * FROM opportunities WHERE user_id = ? ORDER BY id DESC")
      .all(uid) as OpportunityRow[];
    const learning = db
      .prepare("SELECT * FROM learning WHERE user_id = ? ORDER BY id DESC")
      .all(uid) as LearningRow[];

    const completed = tasks.filter((t) => t.status === "Completed").length;
    const avgLearningProgress = learning.length
      ? Math.round(learning.reduce((acc, item) => acc + (Number(item.progress) || 0), 0) / learning.length)
      : 0;

    res.json({
      taskCount: tasks.length,
      completed,
      projectCount: projects.length,
      opportunityCount: opportunities.length,
      learningCount: learning.length,
      avgLearningProgress,
      tasks: tasks.slice(0, 8),
      projects: projects.slice(0, 6),
    });
  });

  // --- Tasks (Roadmap) ---
  const VALID_TASK_STATUSES = new Set(["Pending", "In Progress", "Completed"]);
  const VALID_TASK_CATS = new Set(["Roadmap", "Learning", "Project", "Career", "Application"]);

  app.get("/api/tasks", requireAuth, (req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare("SELECT * FROM tasks WHERE user_id = ? ORDER BY id DESC")
      .all(req.userId);
    res.json(rows);
  });

  app.post("/api/tasks", requireAuth, (req: AuthedRequest, res: Response) => {
    const title = safeString(req.body?.title, 200);
    if (!title) {
      res.status(400).json({ error: "Task title is required." });
      return;
    }
    const rawCat = safeString(req.body?.category, 40);
    const category = VALID_TASK_CATS.has(rawCat) ? rawCat : "Roadmap";
    const dueDate = safeString(req.body?.due_date, 30);
    const rawStatus = safeString(req.body?.status, 30);
    const status = VALID_TASK_STATUSES.has(rawStatus) ? rawStatus : "Pending";
    const completedAt = status === "Completed" ? new Date().toISOString() : "";

    const result = db
      .prepare("INSERT INTO tasks (user_id, title, category, due_date, status, completed_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(req.userId, title, category, dueDate, status, completedAt);
    const created = db.prepare("SELECT * FROM tasks WHERE id = ?").get(result.lastInsertRowid);
    res.status(201).json(created);
  });

  app.put("/api/tasks/:id", requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: "Invalid task ID." });
      return;
    }
    const existing = db
      .prepare("SELECT * FROM tasks WHERE id = ? AND user_id = ?")
      .get(id, req.userId) as TaskRow | undefined;
    if (!existing) {
      res.status(404).json({ error: "Task not found." });
      return;
    }

    const title = safeString(req.body?.title, 200) || existing.title;
    const rawCat = safeString(req.body?.category, 40);
    const category = VALID_TASK_CATS.has(rawCat) ? rawCat : existing.category;
    const dueDate = req.body?.due_date !== undefined ? safeString(req.body.due_date, 30) : existing.due_date;
    const rawStatus = safeString(req.body?.status, 30);
    const status = VALID_TASK_STATUSES.has(rawStatus) ? rawStatus : existing.status;

    let completedAt = existing.completed_at || "";
    if (status === "Completed" && existing.status !== "Completed") {
      completedAt = new Date().toISOString();
    } else if (status === "Completed" && !completedAt) {
      completedAt = new Date().toISOString();
    } else if (status !== "Completed") {
      completedAt = "";
    }

    db.prepare(
      "UPDATE tasks SET title = ?, category = ?, due_date = ?, status = ?, completed_at = ? WHERE id = ? AND user_id = ?"
    ).run(
      title,
      category,
      dueDate,
      status,
      completedAt,
      id,
      req.userId
    );
    const updated = db.prepare("SELECT * FROM tasks WHERE id = ?").get(id);
    res.json(updated);
  });

  app.delete("/api/tasks/:id", requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const info = db.prepare("DELETE FROM tasks WHERE id = ? AND user_id = ?").run(id, req.userId);
    if (info.changes === 0) {
      res.status(404).json({ error: "Task not found." });
      return;
    }
    res.json({ ok: true });
  });

  // --- Projects (Build & Showcase) ---
  const VALID_PROJECT_STATUSES = new Set(["Planned", "In Progress", "Completed"]);

  app.get("/api/projects", requireAuth, (req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare("SELECT * FROM projects WHERE user_id = ? ORDER BY id DESC")
      .all(req.userId);
    res.json(rows);
  });

  app.post("/api/projects", requireAuth, (req: AuthedRequest, res: Response) => {
    const title = safeString(req.body?.title, 180);
    if (!title) {
      res.status(400).json({ error: "Project name is required." });
      return;
    }
    const description = safeString(req.body?.description, 1000);
    const techStack = safeString(req.body?.tech_stack, 300);
    const link = safeHttpUrl(req.body?.link);
    const rawStatus = safeString(req.body?.status, 30);
    const status = VALID_PROJECT_STATUSES.has(rawStatus) ? rawStatus : "In Progress";

    const result = db
      .prepare("INSERT INTO projects (user_id, title, description, tech_stack, link, status) VALUES (?, ?, ?, ?, ?, ?)")
      .run(req.userId, title, description, techStack, link, status);
    const created = db.prepare("SELECT * FROM projects WHERE id = ?").get(result.lastInsertRowid);
    res.status(201).json(created);
  });

  app.put("/api/projects/:id", requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const existing = db
      .prepare("SELECT * FROM projects WHERE id = ? AND user_id = ?")
      .get(id, req.userId) as ProjectRow | undefined;
    if (!existing) {
      res.status(404).json({ error: "Project not found." });
      return;
    }
    const title = safeString(req.body?.title, 180) || existing.title;
    const description =
      req.body?.description !== undefined ? safeString(req.body.description, 1000) : existing.description;
    const techStack =
      req.body?.tech_stack !== undefined ? safeString(req.body.tech_stack, 300) : existing.tech_stack;
    const link = req.body?.link !== undefined ? safeHttpUrl(req.body.link) : existing.link;
    const rawStatus = safeString(req.body?.status, 30);
    const status = VALID_PROJECT_STATUSES.has(rawStatus) ? rawStatus : existing.status;

    db.prepare(
      "UPDATE projects SET title = ?, description = ?, tech_stack = ?, link = ?, status = ? WHERE id = ? AND user_id = ?"
    ).run(title, description, techStack, link, status, id, req.userId);
    res.json(db.prepare("SELECT * FROM projects WHERE id = ?").get(id));
  });

  app.delete("/api/projects/:id", requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const info = db.prepare("DELETE FROM projects WHERE id = ? AND user_id = ?").run(id, req.userId);
    if (info.changes === 0) {
      res.status(404).json({ error: "Project not found." });
      return;
    }
    res.json({ ok: true });
  });

  // --- Opportunities & Internships/Jobs ---
  const VALID_OPP_TYPES = new Set([
    "Internship",
    "Job",
    "Hackathon",
    "Competition",
    "Scholarship",
    "Event",
    "Program",
    "Other",
  ]);
  const VALID_OPP_STATUSES = new Set([
    "Saved",
    "Interested",
    "Applied",
    "Shortlisted",
    "Rejected",
    "Completed",
  ]);

  app.get("/api/opportunities", requireAuth, (req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare("SELECT * FROM opportunities WHERE user_id = ? ORDER BY id DESC")
      .all(req.userId);
    res.json(rows);
  });

  app.post("/api/opportunities", requireAuth, (req: AuthedRequest, res: Response) => {
    const title = safeString(req.body?.title, 180);
    if (!title) {
      res.status(400).json({ error: "Opportunity title is required." });
      return;
    }
    const organization = safeString(req.body?.organization, 160);
    const rawType = safeString(req.body?.type, 40);
    const type = VALID_OPP_TYPES.has(rawType) ? rawType : "Internship";
    const deadline = safeString(req.body?.deadline, 30);
    const link = safeHttpUrl(req.body?.link);
    const rawStatus = safeString(req.body?.status, 30);
    const status = VALID_OPP_STATUSES.has(rawStatus) ? rawStatus : "Saved";

    const result = db
      .prepare(
        "INSERT INTO opportunities (user_id, title, organization, type, deadline, link, status) VALUES (?, ?, ?, ?, ?, ?, ?)"
      )
      .run(req.userId, title, organization, type, deadline, link, status);
    res.status(201).json(db.prepare("SELECT * FROM opportunities WHERE id = ?").get(result.lastInsertRowid));
  });

  app.put("/api/opportunities/:id", requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const existing = db
      .prepare("SELECT * FROM opportunities WHERE id = ? AND user_id = ?")
      .get(id, req.userId) as OpportunityRow | undefined;
    if (!existing) {
      res.status(404).json({ error: "Opportunity not found." });
      return;
    }
    const title = safeString(req.body?.title, 180) || existing.title;
    const organization =
      req.body?.organization !== undefined ? safeString(req.body.organization, 160) : existing.organization;
    const rawType = safeString(req.body?.type, 40);
    const type = VALID_OPP_TYPES.has(rawType) ? rawType : existing.type;
    const deadline = req.body?.deadline !== undefined ? safeString(req.body.deadline, 30) : existing.deadline;
    const link = req.body?.link !== undefined ? safeHttpUrl(req.body.link) : existing.link;
    const rawStatus = safeString(req.body?.status, 30);
    const status = VALID_OPP_STATUSES.has(rawStatus) ? rawStatus : existing.status;

    db.prepare(
      "UPDATE opportunities SET title = ?, organization = ?, type = ?, deadline = ?, link = ?, status = ? WHERE id = ? AND user_id = ?"
    ).run(title, organization, type, deadline, link, status, id, req.userId);
    res.json(db.prepare("SELECT * FROM opportunities WHERE id = ?").get(id));
  });

  app.delete("/api/opportunities/:id", requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const info = db.prepare("DELETE FROM opportunities WHERE id = ? AND user_id = ?").run(id, req.userId);
    if (info.changes === 0) {
      res.status(404).json({ error: "Opportunity not found." });
      return;
    }
    res.json({ ok: true });
  });

  function computeUserSkillBaseline(userId: number, avgLearningProgress: number): number {
    const profileRow = db
      .prepare("SELECT skills, skill_proficiencies FROM profiles WHERE user_id = ?")
      .get(userId) as { skills?: string; skill_proficiencies?: string } | undefined;
    const profMap = parseSkillProficiencies(profileRow?.skill_proficiencies);
    const profVals = Object.values(profMap);
    if (profVals.length > 0) {
      return Math.round(profVals.reduce((a, b) => a + b, 0) / profVals.length);
    }
    const skills = parseJsonArray(profileRow?.skills);
    if (skills.length > 0) {
      return Math.min(95, Math.max(45, Math.round(52 + avgLearningProgress * 0.4)));
    }
    return Math.min(95, Math.max(30, Math.round(40 + avgLearningProgress * 0.5)));
  }

  function recordLearningSnapshot(
    userId: number,
    learningId: number | null,
    courseTitle: string,
    progress: number
  ) {
    const allItems = db
      .prepare("SELECT progress FROM learning WHERE user_id = ?")
      .all(userId) as Array<{ progress: number }>;
    const avgProgress = allItems.length
      ? Math.round(
          allItems.reduce((sum, item) => sum + (Number(item.progress) || 0), 0) /
            allItems.length
        )
      : 0;
    const skillProficiency = computeUserSkillBaseline(userId, avgProgress);
    const nowIso = new Date().toISOString();

    const latest = db
      .prepare(
        "SELECT * FROM learning_history WHERE user_id = ? ORDER BY recorded_at DESC, id DESC LIMIT 1"
      )
      .get(userId) as LearningHistoryRow | undefined;

    if (
      latest &&
      learningId !== null &&
      latest.learning_id === learningId &&
      Date.now() - new Date(latest.recorded_at).getTime() < 2 * 60 * 1000
    ) {
      db.prepare(
        "UPDATE learning_history SET course_title = ?, progress = ?, avg_progress = ?, skill_proficiency = ?, recorded_at = ? WHERE id = ?"
      ).run(courseTitle, progress, avgProgress, skillProficiency, nowIso, latest.id);
      return;
    }

    db.prepare(
      "INSERT INTO learning_history (user_id, learning_id, course_title, progress, avg_progress, skill_proficiency, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).run(userId, learningId, courseTitle, progress, avgProgress, skillProficiency, nowIso);
  }

  // --- Learning & Upskill ---
  app.get("/api/learning", requireAuth, (req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare("SELECT * FROM learning WHERE user_id = ? ORDER BY id DESC")
      .all(req.userId);
    res.json(rows);
  });

  app.get("/api/learning/history", requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.userId!;
    let history = db
      .prepare(
        "SELECT * FROM learning_history WHERE user_id = ? ORDER BY recorded_at ASC, id ASC"
      )
      .all(uid) as LearningHistoryRow[];

    if (history.length === 0) {
      const existingCourses = db
        .prepare("SELECT * FROM learning WHERE user_id = ? ORDER BY id ASC")
        .all(uid) as LearningRow[];

      if (existingCourses.length > 0) {
        const insertStmt = db.prepare(
          "INSERT INTO learning_history (user_id, learning_id, course_title, progress, avg_progress, skill_proficiency, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
        );
        const stepCount = Math.max(3, existingCourses.length);
        for (let idx = 0; idx < existingCourses.length; idx++) {
          const course = existingCourses[idx];
          const subset = existingCourses.slice(0, idx + 1);
          const avgProg = Math.round(
            subset.reduce((s, c) => s + (Number(c.progress) || 0), 0) / subset.length
          );
          const skillProf = computeUserSkillBaseline(uid, avgProg);
          const daysBack = (stepCount - 1 - idx) * 7;
          const recordedAt = new Date(Date.now() - daysBack * 24 * 60 * 60 * 1000).toISOString();
          insertStmt.run(uid, course.id, course.title, course.progress, avgProg, skillProf, recordedAt);
        }
        history = db
          .prepare(
            "SELECT * FROM learning_history WHERE user_id = ? ORDER BY recorded_at ASC, id ASC"
          )
          .all(uid) as LearningHistoryRow[];
      }
    }

    res.json(history);
  });

  app.post("/api/learning", requireAuth, (req: AuthedRequest, res: Response) => {
    const title = safeString(req.body?.title, 180);
    if (!title) {
      res.status(400).json({ error: "Course or skill title is required." });
      return;
    }
    const provider = safeString(req.body?.provider, 120);
    const rawProg = Number(req.body?.progress);
    const progress = Number.isFinite(rawProg) ? Math.max(0, Math.min(100, Math.round(rawProg))) : 0;
    const url = safeHttpUrl(req.body?.url);

    const result = db
      .prepare("INSERT INTO learning (user_id, title, provider, progress, url) VALUES (?, ?, ?, ?, ?)")
      .run(req.userId, title, provider, progress, url);
    const createdId = Number(result.lastInsertRowid);
    recordLearningSnapshot(req.userId!, createdId, title, progress);
    res.status(201).json(db.prepare("SELECT * FROM learning WHERE id = ?").get(createdId));
  });

  app.put("/api/learning/:id", requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const existing = db
      .prepare("SELECT * FROM learning WHERE id = ? AND user_id = ?")
      .get(id, req.userId) as LearningRow | undefined;
    if (!existing) {
      res.status(404).json({ error: "Learning item not found." });
      return;
    }
    const title = safeString(req.body?.title, 180) || existing.title;
    const provider = req.body?.provider !== undefined ? safeString(req.body.provider, 120) : existing.provider;
    const rawProg = req.body?.progress !== undefined ? Number(req.body.progress) : existing.progress;
    const progress = Number.isFinite(rawProg) ? Math.max(0, Math.min(100, Math.round(rawProg))) : existing.progress;
    const url = req.body?.url !== undefined ? safeHttpUrl(req.body.url) : existing.url;

    db.prepare("UPDATE learning SET title = ?, provider = ?, progress = ?, url = ? WHERE id = ? AND user_id = ?").run(
      title,
      provider,
      progress,
      url,
      id,
      req.userId
    );
    recordLearningSnapshot(req.userId!, id, title, progress);
    res.json(db.prepare("SELECT * FROM learning WHERE id = ?").get(id));
  });

  app.delete("/api/learning/:id", requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const existing = db
      .prepare("SELECT * FROM learning WHERE id = ? AND user_id = ?")
      .get(id, req.userId) as LearningRow | undefined;
    const info = db.prepare("DELETE FROM learning WHERE id = ? AND user_id = ?").run(id, req.userId);
    if (info.changes === 0) {
      res.status(404).json({ error: "Learning item not found." });
      return;
    }
    if (existing) {
      recordLearningSnapshot(req.userId!, null, `Removed ${existing.title}`, 0);
    }
    res.json({ ok: true });
  });

  // --- Conversations & AI Career Agent ---
  app.get("/api/conversations", requireAuth, (req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare("SELECT id, role, content, created_at FROM conversations WHERE user_id = ? ORDER BY id ASC LIMIT 60")
      .all(req.userId) as ConversationRow[];
    res.json(rows);
  });

  app.delete("/api/conversations", requireAuth, (req: AuthedRequest, res: Response) => {
    db.prepare("DELETE FROM conversations WHERE user_id = ?").run(req.userId);
    res.json({ ok: true });
  });

  const CHAT_MODELS = new Set(["gemini-4-hydrogen", "gemini-3.1-flash-lite"]);
  const ROLE_INSTRUCTIONS: Record<string, string> = {
    coach:
      "Act as the CareerOS AI Career Coach: give concrete, encouraging, honest career guidance tied directly to their profile, skills, projects, and roadmap.",
    interviewer:
      "Act as a Senior Technical & Behavioral Interviewer: probe the student's projects for architecture trade-offs, evaluate explanations candidly, and suggest stronger STAR framing.",
    reviewer:
      "Act as a Hiring Manager & Portfolio Reviewer: critique resume bullets, project positioning, and missing evidence with crisp, high-bar actionable edits.",
    strategist:
      "Act as a Learning & Skill Strategist: diagnose skill gaps, prioritize high-leverage coursework and portfolio builds, and sequence weekly execution steps.",
  };

  app.post("/api/agent", requireAuth, async (req: AuthedRequest, res: Response) => {
    const message = safeString(req.body?.message, 2500);
    if (!message) {
      res.status(400).json({ error: "Please enter a message for your AI Career Agent." });
      return;
    }

    const requestedModel = safeString(req.body?.model, 60);
    const model = CHAT_MODELS.has(requestedModel) ? requestedModel : "gemini-4-hydrogen";
    const rolePreset = safeString(req.body?.rolePreset, 40) || "coach";
    const customInstruction = safeString(req.body?.customInstruction, 1500);

    try {
      const ai = getGeminiClient();
      const uid = req.userId!;
      const ctx = buildUserContext(uid);

      const history = db
        .prepare("SELECT role, content FROM conversations WHERE user_id = ? ORDER BY id DESC LIMIT 16")
        .all(uid) as { role: string; content: string }[];
      history.reverse();

      db.prepare("INSERT INTO conversations (user_id, role, content) VALUES (?, 'user', ?)").run(uid, message);

      const activeRoleDirective =
        rolePreset === "custom" && customInstruction
          ? customInstruction
          : ROLE_INSTRUCTIONS[rolePreset] || ROLE_INSTRUCTIONS.coach;

      const systemInstruction = `${activeRoleDirective}

You have direct read access to this student's live CareerOS workspace state across all modules (Discover, Roadmap, Learn & Upskill, Build & Showcase, Opportunities, Professional Identity, Internships & Jobs):
${JSON.stringify(ctx, null, 2)}

Guidelines:
- Reference their existing projects, skills, or roadmap tasks naturally so everything feels connected.
- Keep your response clear, structured, and actionable without empty fluff.
- When helpful, include up to 3 concrete suggested actions (roadmap tasks, learning items, project ideas, or opportunity ideas) in the structured suggestedActions array so the student can save them directly into their workspace with one click.`;

      const chatHistory: Content[] = history.map((h) => ({
        role: h.role === "assistant" ? "model" : "user",
        parts: [{ text: h.content }],
      }));

      const chat = ai.chats.create({
        model,
        history: chatHistory,
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              answer: {
                type: Type.STRING,
                description: "The thoughtful, practical coaching response in clean markdown or structured plain text.",
              },
              suggestedActions: {
                type: Type.ARRAY,
                description: "Optional concrete items the student can add directly into their CareerOS workspace (max 3).",
                items: {
                  type: Type.OBJECT,
                  properties: {
                    resource: {
                      type: Type.STRING,
                      description: "One of: tasks, learning, projects, opportunities",
                    },
                    label: {
                      type: Type.STRING,
                      description: "Short button label describing the action, e.g. Add task to Roadmap",
                    },
                    title: {
                      type: Type.STRING,
                      description: "Title of the task, course, project, or opportunity",
                    },
                    detail: {
                      type: Type.STRING,
                      description: "Category (for task), provider (for learning), tech stack or description (for project), or organization/type (for opportunity)",
                    },
                  },
                },
              },
            },
            required: ["answer"],
          },
        },
      });

      const response = await chat.sendMessage({ message });

      const rawText = (response.text || "").trim();
      let parsed: { answer: string; suggestedActions?: Array<{ resource: string; label: string; title: string; detail?: string }> };
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = { answer: rawText || "I reviewed your workspace. Let me know which goal you want to focus on next." };
      }

      const answer = parsed.answer || "Here is your updated guidance.";
      const suggestedActions = Array.isArray(parsed.suggestedActions)
        ? parsed.suggestedActions
            .filter((a) => ["tasks", "learning", "projects", "opportunities"].includes(a.resource) && a.title)
            .slice(0, 3)
        : [];

      db.prepare("INSERT INTO conversations (user_id, role, content) VALUES (?, 'assistant', ?)").run(uid, answer);

      res.json({ answer, suggestedActions, model });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to generate response from AI Career Agent.";
      const status = msg.includes("GEMINI_API_KEY") ? 503 : 500;
      res.status(status).json({ error: msg });
    }
  });

  // --- Module-Specific AI Workspace Generators (connects Discover, Roadmap, Identity, Jobs) ---
  app.post("/api/agent/assist", requireAuth, async (req: AuthedRequest, res: Response) => {
    const mode = safeString(req.body?.mode, 40);
    const goal = safeString(req.body?.goal, 400);
    const uid = req.userId!;
    const ctx = buildUserContext(uid);

    if (!["roadmap", "discover", "identity", "interview"].includes(mode)) {
      res.status(400).json({ error: "Unsupported AI assist mode." });
      return;
    }

    try {
      const ai = getGeminiClient();

      if (mode === "roadmap") {
        const response = await ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: `Student context:\n${JSON.stringify(ctx)}\n\nGoal to plan: ${goal || "Build skills and portfolio for my next internship or role."}`,
          config: {
            systemInstruction:
              "Create 4 concrete, realistic, sequential roadmap tasks for this student based on their profile and goal. Each task should be actionable within 1-2 weeks.",
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  category: { type: Type.STRING, description: "One of: Roadmap, Learning, Project, Career, Application" },
                  due_date: { type: Type.STRING, description: "YYYY-MM-DD relative to December 2026" },
                },
                required: ["title", "category"],
              },
            },
          },
        });
        const tasks = JSON.parse((response.text || "[]").trim());
        res.json({ tasks: Array.isArray(tasks) ? tasks.slice(0, 5) : [] });
        return;
      }

      if (mode === "discover") {
        const response = await ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: `Student context:\n${JSON.stringify(ctx)}\n\nCuriosity / question: ${goal || "Recommend career paths that fit my current skills and interests."}`,
          config: {
            systemInstruction:
              "Recommend 3 well-matched career directions for this student based on their profile, skills, and projects. Explain why each fits and suggest one concrete starter project.",
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  track: { type: Type.STRING },
                  fitReason: { type: Type.STRING },
                  keySkills: { type: Type.ARRAY, items: { type: Type.STRING } },
                  starterProject: { type: Type.STRING },
                },
                required: ["track", "fitReason", "keySkills", "starterProject"],
              },
            },
          },
        });
        const recommendations = JSON.parse((response.text || "[]").trim());
        res.json({ recommendations: Array.isArray(recommendations) ? recommendations.slice(0, 3) : [] });
        return;
      }

      if (mode === "identity") {
        const response = await ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: `Student context:\n${JSON.stringify(ctx)}\n\nTarget role or focus: ${goal || "Software / Tech internship"}`,
          config: {
            systemInstruction:
              "Craft a crisp professional headline, a 3-sentence bio, and 4 strong impact-focused resume bullet points derived strictly from the student's actual projects and skills (no fabricated metrics).",
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                headline: { type: Type.STRING },
                bio: { type: Type.STRING },
                resumeBullets: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ["headline", "bio", "resumeBullets"],
            },
          },
        });
        const identity = JSON.parse((response.text || "{}").trim());
        res.json({ identity });
        return;
      }

      // mode === "interview"
      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: `Student context:\n${JSON.stringify(ctx)}\n\nTarget internship or job: ${goal || "Software Engineering Intern"}`,
        config: {
          systemInstruction:
            "Generate 4 tailored interview preparation questions referencing the student's real projects and skills, plus a brief tip for answering each well.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                focusArea: { type: Type.STRING },
                coachingTip: { type: Type.STRING },
              },
              required: ["question", "focusArea", "coachingTip"],
            },
          },
        },
      });
      const questions = JSON.parse((response.text || "[]").trim());
      res.json({ questions: Array.isArray(questions) ? questions.slice(0, 4) : [] });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "AI assist request failed.";
      const status = msg.includes("GEMINI_API_KEY") ? 503 : 500;
      res.status(status).json({ error: msg });
    }
  });

  // --- Cloud SQL Pinned Workspace Library (Firebase-Auth verified) ---
  const VALID_WORKSPACE_KINDS = new Set(["drive", "doc", "slide", "sheet", "task"]);

  app.get("/api/sql/workspace-items", requireFirebaseAuth, async (req: FirebaseAuthRequest, res: Response) => {
    try {
      const fbUser = req.firebaseUser!;
      await getOrCreateSqlUser(
        fbUser.uid,
        fbUser.email || "user@example.com",
        typeof fbUser.name === "string" && fbUser.name ? fbUser.name : "CareerOS User"
      );
      const items = await listUserWorkspaceItems(fbUser.uid);
      res.json(items);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Failed to load saved workspace items.";
      res.status(500).json({ error: msg });
    }
  });

  app.post("/api/sql/workspace-items", requireFirebaseAuth, async (req: FirebaseAuthRequest, res: Response) => {
    const fbUser = req.firebaseUser!;
    const externalId = safeString(req.body?.externalId, 240);
    const kind = safeString(req.body?.kind, 32);
    const title = safeString(req.body?.title, 240);
    const mimeType = safeString(req.body?.mimeType, 160);
    const webUrl = safeHttpUrl(req.body?.webUrl);
    const notes = safeString(req.body?.notes, 1000);

    if (!externalId || !title || !VALID_WORKSPACE_KINDS.has(kind)) {
      res.status(400).json({ error: "Valid externalId, kind, and title are required." });
      return;
    }

    try {
      const saved = await saveUserWorkspaceItem(
        fbUser.uid,
        fbUser.email || "user@example.com",
        typeof fbUser.name === "string" && fbUser.name ? fbUser.name : "CareerOS User",
        { externalId, kind, title, mimeType, webUrl, notes }
      );
      res.status(201).json(saved);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Failed to save workspace item.";
      res.status(500).json({ error: msg });
    }
  });

  app.delete("/api/sql/workspace-items/:id", requireFirebaseAuth, async (req: FirebaseAuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid workspace item ID." });
      return;
    }

    try {
      const removed = await deleteUserWorkspaceItem(req.firebaseUser!.uid, id);
      if (!removed) {
        res.status(404).json({ error: "Workspace item not found." });
        return;
      }
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Failed to remove workspace item.";
      res.status(500).json({ error: msg });
    }
  });

  // --- Audio Transcription (Pre-recorded / Uploaded via gemini-3.5-transcribe) ---
  app.post("/api/audio/transcribe", requireAuth, async (req: AuthedRequest, res: Response) => {
    const audioBase64 = typeof req.body?.audioBase64 === "string" ? req.body.audioBase64.trim() : "";
    const rawMime = safeString(req.body?.mimeType, 80).toLowerCase() || "audio/mp3";
    const promptText =
      safeString(req.body?.prompt, 300) ||
      "Transcribe this audio accurately with clear punctuation and paragraph breaks.";

    if (!audioBase64) {
      res.status(400).json({ error: "Please upload or record an audio file to transcribe." });
      return;
    }

    const allowedAudioMime =
      rawMime.startsWith("audio/") || rawMime === "video/webm" || rawMime === "application/ogg";
    if (!allowedAudioMime) {
      res.status(400).json({ error: "Unsupported audio format. Use MP3, WAV, WebM, OGG, or M4A." });
      return;
    }

    try {
      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: "gemini-3.5-transcribe",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: rawMime,
                data: audioBase64,
              },
            },
            { text: promptText },
          ],
        },
      });

      res.json({ transcript: (response.text || "").trim() });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Audio transcription failed.";
      const status = msg.includes("GEMINI_API_KEY") ? 503 : 500;
      res.status(status).json({ error: msg });
    }
  });

  // --- Decisions API (Sort, Score & Decide via gemini-decision-1) ---
  app.post("/api/decisions/evaluate", requireAuth, async (req: AuthedRequest, res: Response) => {
    const inputText = safeString(req.body?.inputText, 12000);
    const preset = safeString(req.body?.preset, 40) || "project_readiness";

    if (!inputText) {
      res.status(400).json({ error: "Please provide text or workspace details to evaluate." });
      return;
    }

    type DecisionQuestionMap = Record<
      string,
      | {
          type: "noul";
          instructions: string;
          criteria?: { true_description: string; false_description: string };
        }
      | {
          type: "choice";
          instructions: string;
          criteria: Record<string, string>;
        }
      | {
          type: "score";
          instructions: string;
          criteria: string[];
        }
    >;

    let questions: DecisionQuestionMap = {};

    if (preset === "project_readiness") {
      questions = {
        has_clear_problem_and_outcome: {
          type: "noul",
          instructions: "Does the submission clearly explain a real problem solved and concrete outcome?",
          criteria: {
            true_description: "States both a concrete problem/use-case and a clear outcome or capability.",
            false_description: "Vague description, buzzwords only, or missing what the project actually achieves.",
          },
        },
        recommended_track: {
          type: "choice",
          instructions: "Which engineering career track does this work align with most strongly?",
          criteria: {
            fullstack_web: "Web apps, React/TypeScript UIs, APIs, and databases.",
            applied_ai_ml: "LLM workflows, ML models, data pipelines, or AI tooling.",
            backend_systems: "Distributed systems, storage engines, infrastructure, or high-scale APIs.",
            data_analytics: "Dashboards, SQL analytics, experimentation, or business intelligence.",
            other: "Work primarily outside these four software tracks.",
          },
        },
        portfolio_strength: {
          type: "score",
          instructions: "Rate the portfolio readiness of this project description for technical internship applications.",
          criteria: [
            "Early idea: lacks technical stack or clear deliverables.",
            "Basic build: working concept but thin technical depth or verification.",
            "Solid project: clear stack, execution details, and user-facing value.",
            "Interview-ready showcase: compelling technical depth, measurable impact, and clarity.",
          ],
        },
      };
    } else if (preset === "resume_bullet") {
      questions = {
        action_and_impact_present: {
          type: "noul",
          instructions: "Does this bullet pair a strong engineering action with verifiable technical scope or impact?",
          criteria: {
            true_description: "Uses specific technical actions plus concrete scope, scale, or outcome.",
            false_description: "Generic duty statement or missing concrete outcome.",
          },
        },
        resume_category: {
          type: "choice",
          instructions: "Which primary resume competency does this bullet demonstrate best?",
          criteria: {
            system_architecture: "Designing APIs, schemas, reliability, or scaling.",
            product_execution: "Shipping user-facing features and UX workflows.",
            ai_automation: "Building intelligent features, models, or automation pipelines.",
            collaboration_leadership: "Mentoring, cross-team delivery, or open-source coordination.",
          },
        },
        bullet_impact_score: {
          type: "score",
          instructions: "Rate the overall strength of this resume bullet for top tech recruiting screens.",
          criteria: [
            "Weak: passive wording with no specific tech or result.",
            "Fair: mentions tools used, but lacks clear impact.",
            "Strong: specific technical action and clear functional result.",
            "Exceptional: crisp action verb, clear architecture/tools, and compelling impact.",
          ],
        },
      };
    } else if (preset === "opportunity_fit") {
      const uid = req.userId!;
      const ctx = buildUserContext(uid);
      const profileSummary = JSON.stringify({
        headline: ctx.profile.headline,
        degree: ctx.profile.degree,
        skills: ctx.profile.skills,
        projects: ctx.projects.map((p) => ({ title: p.title, tech_stack: p.tech_stack })),
      });
      questions = {
        strong_skill_match: {
          type: "noul",
          instructions: `Given the student profile (${profileSummary}), is the student already a competitive match for this opportunity?`,
          criteria: {
            true_description: "Core required skills align closely with the student's listed skills and projects.",
            false_description: "Major foundational gaps exist relative to the student's profile.",
          },
        },
        application_priority: {
          type: "choice",
          instructions: `Based on the student's profile (${profileSummary}), how should they prioritize this opportunity?`,
          criteria: {
            apply_immediately: "Strong match today; apply right away.",
            upskill_then_apply: "Promising stretch role; close 1-2 skill gaps first.",
            networking_exploratory: "Worth exploring via contacts or info session.",
            skip_misaligned: "Poor fit with current goals and skills.",
          },
        },
        readiness_score: {
          type: "score",
          instructions: `Rate how well the student's current profile (${profileSummary}) aligns with this opportunity.`,
          criteria: [
            "Low match: minimal overlap with current skills.",
            "Partial match: transferable skills present, key domain gaps remain.",
            "Good match: solid overlap across core stack and projects.",
            "Ideal match: directly fits the student's skills, projects, and trajectory.",
          ],
        },
      };
    } else if (preset === "custom") {
      const custom = req.body?.custom as
        | {
            yesNoQuestion?: string;
            choiceQuestion?: string;
            choiceOptions?: Array<{ id?: string; description?: string }>;
            scoreQuestion?: string;
            scoreLevels?: string[];
          }
        | undefined;

      const qMap: DecisionQuestionMap = {};
      const yesNo = safeString(custom?.yesNoQuestion, 240);
      if (yesNo) {
        qMap.custom_yes_no = {
          type: "noul",
          instructions: yesNo,
        };
      }

      const choiceInst = safeString(custom?.choiceQuestion, 240);
      const rawOpts = Array.isArray(custom?.choiceOptions) ? custom.choiceOptions : [];
      const criteriaMap: Record<string, string> = {};
      for (const opt of rawOpts.slice(0, 10)) {
        const cleanKey = safeString(opt?.id, 48).replace(/[^A-Za-z0-9_-]/g, "_");
        if (cleanKey) {
          criteriaMap[cleanKey] = safeString(opt?.description, 200);
        }
      }
      if (choiceInst && Object.keys(criteriaMap).length >= 2) {
        qMap.custom_choice = {
          type: "choice",
          instructions: choiceInst,
          criteria: criteriaMap,
        };
      }

      const scoreInst = safeString(custom?.scoreQuestion, 240);
      const levels = Array.isArray(custom?.scoreLevels)
        ? custom.scoreLevels.map((l) => safeString(l, 180)).filter(Boolean).slice(0, 10)
        : [];
      if (scoreInst && levels.length >= 2) {
        qMap.custom_score = {
          type: "score",
          instructions: scoreInst,
          criteria: levels,
        };
      }

      if (Object.keys(qMap).length === 0) {
        res.status(400).json({
          error:
            "Provide at least one custom Yes/No question, a Choice question (2+ options), or a Rubric score (2+ levels).",
        });
        return;
      }
      questions = qMap;
    } else {
      res.status(400).json({ error: "Unsupported decision evaluation preset." });
      return;
    }

    try {
      const decisionsAi = getDecisionsClient();
      const result = await decisionsAi.decisions.create({
        model: "gemini-decision-1",
        input: inputText,
        questions,
      });

      if (!result.answers) {
        res.status(400).json({
          error: "Evaluation could not be completed for this input.",
          promptFeedback: result.prompt_feedback || null,
        });
        return;
      }

      res.json({
        answers: result.answers,
        usage: result.usage || null,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Decisions evaluation failed.";
      const status = msg.includes("GEMINI_API_KEY") ? 503 : 500;
      res.status(status).json({ error: msg });
    }
  });

  // --- Vite / Static Serving ---
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve("dist");
    app.use(express.static(distPath));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  const httpServer = http.createServer(app);
  attachLiveWebSockets({
    httpServer,
    verifyToken,
    userExists: (userId: number) =>
      Boolean(db.prepare("SELECT id FROM users WHERE id = ?").get(userId)),
  });

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`CareerOS server listening on http://localhost:${PORT}`);
  });
}

startServer();
