import express from "express";
import sqlite3 from "sqlite3";
import crypto from "crypto";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const db = new sqlite3.Database(path.join(__dirname, "db.sqlite"));

app.use(express.json({ limit: "10mb" }));
app.use(express.static("public"));

/* ===== HELPERS ===== */
function randomNick(){
  const a = ["Silent","Dark","Hidden","Blue","Ghost","Void","Neo","Shadow"];
  const b = ["Fox","Wolf","Node","User","Cipher","Signal","Anon"];
  return a[Math.floor(Math.random()*a.length)] +
         b[Math.floor(Math.random()*b.length)];
}

/* ===== DATABASE ===== */
db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      code TEXT PRIMARY KEY,
      nickname TEXT,
      avatar TEXT
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS chats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT,
      password TEXT,
      expires INTEGER
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_id INTEGER,
      author TEXT,
      avatar TEXT,
      content TEXT,
      created INTEGER
    )
  `);
});

/* ===== CLEANUP ===== */
setInterval(() => {
  const now = Date.now();
  db.run("DELETE FROM chats WHERE expires <= ?", [now]);
  db.run("DELETE FROM messages WHERE chat_id NOT IN (SELECT id FROM chats)");
}, 60 * 1000);

/* ===== AUTH ===== */
app.post("/api/register", (_, res) => {
  const code = crypto.randomBytes(4).toString("hex");
  const nickname = randomNick();
  db.run(
    "INSERT INTO users(code,nickname) VALUES(?,?)",
    [code, nickname]
  );
  res.json({ code, nickname });
});

app.post("/api/login", (req, res) => {
  db.get(
    "SELECT code FROM users WHERE code=?",
    [req.body.code],
    (_, row) => row ? res.json({ ok:true }) : res.status(401).end()
  );
});

/* ===== PROFILE ===== */
app.get("/api/me", (req, res) => {
  db.get(
    "SELECT nickname, avatar FROM users WHERE code=?",
    [req.headers["x-code"]],
    (_, row) => res.json(row)
  );
});

app.post("/api/me", (req, res) => {
  const { nickname, avatar } = req.body;
  db.run(
    "UPDATE users SET nickname=?, avatar=? WHERE code=?",
    [nickname, avatar, req.headers["x-code"]]
  );
  res.json({ ok:true });
});

/* ===== CHAT ===== */
app.post("/api/chat/create", (req, res) => {
  const { name, password } = req.body;
  if (!name || !password) return res.status(400).end();

  const now = Date.now();
  const expires = now + 24 * 60 * 60 * 1000;

  db.get(
    "SELECT id FROM chats WHERE name=? AND expires>?",
    [name.trim(), now],
    (_, row) => {
      if (row) return res.status(409).end();
      db.run(
        "INSERT INTO chats(name,password,expires) VALUES(?,?,?)",
        [name.trim(), password, expires],
        function () {
          res.json({ chatId: this.lastID, expires });
        }
      );
    }
  );
});

app.post("/api/chat/join", (req, res) => {
  const { name, password } = req.body;
  db.get(
    "SELECT * FROM chats WHERE name=? AND expires>?",
    [name.trim(), Date.now()],
    (_, chat) => {
      if (!chat) return res.status(404).end();
      if (chat.password !== password) return res.status(403).end();
      res.json({ chatId: chat.id, expires: chat.expires });
    }
  );
});

app.post("/api/chat/extend", (req, res) => {
  const expires = Date.now() + 24 * 60 * 60 * 1000;
  db.run("UPDATE chats SET expires=? WHERE id=?", [
    expires,
    req.body.chatId
  ]);
  res.json({ expires });
});

/* ===== MESSAGES ===== */
app.post("/api/message", (req, res) => {
  const { chatId, author, avatar, content } = req.body;
  if (!content) return res.status(400).end();

  db.run(
    "INSERT INTO messages(chat_id,author,avatar,content,created) VALUES(?,?,?,?,?)",
    [chatId, author, avatar, content, Date.now()]
  );
  res.json({ ok:true });
});

app.get("/api/messages/:id", (req, res) => {
  db.all(
    "SELECT author, avatar, content, created FROM messages WHERE chat_id=? ORDER BY created",
    [req.params.id],
    (_, rows) => res.json(rows)
  );
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log("✅ Server running on port", PORT);
});

