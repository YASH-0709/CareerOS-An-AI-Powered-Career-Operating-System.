import Database from "better-sqlite3";
import fs from "fs";
import path from "path";

const dataDir = path.resolve("data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const db = new Database(path.join(dataDir, "careeros.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  headline TEXT DEFAULT '',
  degree TEXT DEFAULT '',
  institution TEXT DEFAULT '',
  skills TEXT DEFAULT '[]',
  skill_proficiencies TEXT DEFAULT '{}',
  skill_evidence TEXT DEFAULT '{}',
  interests TEXT DEFAULT '[]',
  bio TEXT DEFAULT '',
  location TEXT DEFAULT '',
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT DEFAULT 'Roadmap',
  due_date TEXT DEFAULT '',
  status TEXT DEFAULT 'Pending',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  tech_stack TEXT DEFAULT '',
  link TEXT DEFAULT '',
  status TEXT DEFAULT 'In Progress',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS opportunities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  organization TEXT DEFAULT '',
  type TEXT DEFAULT 'Internship',
  deadline TEXT DEFAULT '',
  link TEXT DEFAULT '',
  status TEXT DEFAULT 'Saved'
);
CREATE TABLE IF NOT EXISTS learning (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  provider TEXT DEFAULT '',
  progress INTEGER DEFAULT 0,
  url TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS learning_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  learning_id INTEGER,
  course_title TEXT DEFAULT '',
  progress INTEGER DEFAULT 0,
  avg_progress INTEGER DEFAULT 0,
  skill_proficiency INTEGER DEFAULT 0,
  recorded_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`);

const taskColumns = db.prepare("PRAGMA table_info(tasks)").all() as Array<{ name: string }>;
if (!taskColumns.some((col) => col.name === "completed_at")) {
  db.exec("ALTER TABLE tasks ADD COLUMN completed_at TEXT DEFAULT ''");
  db.exec(
    "UPDATE tasks SET completed_at = COALESCE(NULLIF(created_at, ''), CURRENT_TIMESTAMP) WHERE status = 'Completed' AND (completed_at IS NULL OR completed_at = '')"
  );
}

const profileColumns = db.prepare("PRAGMA table_info(profiles)").all() as Array<{ name: string }>;
if (!profileColumns.some((col) => col.name === "skill_proficiencies")) {
  db.exec("ALTER TABLE profiles ADD COLUMN skill_proficiencies TEXT DEFAULT '{}'");
}
if (!profileColumns.some((col) => col.name === "skill_evidence")) {
  db.exec("ALTER TABLE profiles ADD COLUMN skill_evidence TEXT DEFAULT '{}'");
}

export default db;
