import { pool } from "./mysql.js";
import "dotenv/config";
import express from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { v4 as uuid } from "uuid";
import { readDb, writeDb, publicUser } from "./db.js";
import { authenticate, allow, secret } from "./middleware.js";

const app = express();
app.use(cors({ origin: process.env.CLIENT_ORIGIN || "http://localhost:5173" }));
app.use(express.json({ limit: "1mb" }));
const clean = s => typeof s === "string" ? s.trim() : "";
const tokenFor = user => jwt.sign({ id: user.id, role: user.role }, secret, { expiresIn: "12h" });

app.get("/api/health", (_req, res) => res.json({ status: "ok", service: "CareConnect API" }));
app.get("/api/db-test", async (req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT DATABASE() AS databaseName"
    );

    res.json({
      status: "connected",
      database: rows[0].databaseName
    });
  } catch (error) {
    console.error("MySQL connection error:", error.message);
    res.status(500).json({
      status: "error",
      message: "Database connection failed"
    });
  }
});

app.post("/api/auth/register", async (req, res) => {
  const name = clean(req.body.name), email = clean(req.body.email).toLowerCase();
  const password = req.body.password, phone = clean(req.body.phone);
  if (!name || !email || typeof password !== "string" || password.length < 8)
    return res.status(400).json({ message: "Name, email and password (8+ characters) are required" });
  const db = readDb();
  if (db.users.some(u => u.email === email)) return res.status(409).json({ message: "Email already registered" });
  const user = { id: uuid(), name, email, phone, role: "patient", passwordHash: await bcrypt.hash(password, 10), createdAt: new Date().toISOString() };
  db.users.push(user); writeDb(db);
  res.status(201).json({ token: tokenFor(user), user: publicUser(user) });
});
app.post("/api/auth/login", async (req, res) => {
  const email = clean(req.body.email).toLowerCase(), password = req.body.password || "";
  const user = readDb().users.find(u => u.email === email);
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) return res.status(401).json({ message: "Invalid email or password" });
  res.json({ token: tokenFor(user), user: publicUser(user) });
});
app.get("/api/auth/me", authenticate, (req, res) => res.json({ user: publicUser(req.user) }));

app.get("/api/doctors", (_req, res) => {
  const doctors = readDb().users.filter(u => u.role === "doctor").map(u => ({
    id: u.id, name: u.name, specialty: u.specialty || "General Physician",
    qualification: u.qualification || "", experience: u.experience || 0
  }));
  res.json(doctors);
});

app.get("/api/appointments", authenticate, (req, res) => {
  const db = readDb();
  let rows = db.appointments;
  if (req.user.role === "patient") rows = rows.filter(a => a.patientId === req.user.id);
  if (req.user.role === "doctor") rows = rows.filter(a => a.doctorId === req.user.id);
  rows = rows.map(a => ({
    ...a,
    patient: publicUser(db.users.find(u => u.id === a.patientId) || { id: a.patientId, name: "Unknown patient" }),
    doctor: publicUser(db.users.find(u => u.id === a.doctorId) || { id: a.doctorId, name: "Unknown doctor" })
  }));
  res.json(rows.sort((a,b) => new Date(b.date) - new Date(a.date)));
});
app.post("/api/appointments", authenticate, allow("patient"), (req, res) => {
  const { doctorId, date, time, reason } = req.body;
  if (!doctorId || !date || !time || !clean(reason)) return res.status(400).json({ message: "Doctor, date, time and reason are required" });
  const db = readDb();
  const doctor = db.users.find(u => u.id === doctorId && u.role === "doctor");
  if (!doctor) return res.status(404).json({ message: "Doctor not found" });
  const when = new Date(`${date}T${time}:00`);
  if (Number.isNaN(when.getTime()) || when <= new Date()) return res.status(400).json({ message: "Choose a future appointment time" });
  const conflict = db.appointments.some(a => a.doctorId === doctorId && a.date === date && a.time === time && a.status !== "cancelled");
  if (conflict) return res.status(409).json({ message: "That slot is already booked. Please choose another time." });
  const appointment = { id: uuid(), patientId: req.user.id, doctorId, date, time, reason: clean(reason), status: "pending", createdAt: new Date().toISOString() };
  db.appointments.push(appointment); writeDb(db); res.status(201).json(appointment);
});
app.patch("/api/appointments/:id/status", authenticate, allow("doctor","admin"), (req, res) => {
  const { status } = req.body;
  if (!["confirmed","completed","cancelled"].includes(status)) return res.status(400).json({ message: "Invalid status" });
  const db = readDb(), item = db.appointments.find(a => a.id === req.params.id);
  if (!item) return res.status(404).json({ message: "Appointment not found" });
  if (req.user.role === "doctor" && item.doctorId !== req.user.id) return res.status(403).json({ message: "This appointment is assigned to another doctor" });
  item.status = status; item.updatedAt = new Date().toISOString(); writeDb(db); res.json(item);
});
app.delete("/api/appointments/:id", authenticate, (req, res) => {
  const db = readDb(), item = db.appointments.find(a => a.id === req.params.id);
  if (!item) return res.status(404).json({ message: "Appointment not found" });
  if (req.user.role !== "admin" && !(req.user.role === "patient" && item.patientId === req.user.id))
    return res.status(403).json({ message: "You cannot cancel this appointment" });
  item.status = "cancelled"; item.updatedAt = new Date().toISOString(); writeDb(db); res.json({ message: "Appointment cancelled" });
});

app.post("/api/prescriptions", authenticate, allow("doctor"), (req, res) => {
  const { appointmentId, diagnosis, medicines, instructions, followUpDate } = req.body;
  if (!appointmentId || !clean(diagnosis) || !Array.isArray(medicines) || medicines.length === 0)
    return res.status(400).json({ message: "Appointment, diagnosis and at least one medicine are required" });
  const db = readDb(), appointment = db.appointments.find(a => a.id === appointmentId && a.doctorId === req.user.id);
  if (!appointment) return res.status(404).json({ message: "Doctor appointment not found" });
  const normalized = medicines.map(m => ({ name: clean(m.name), dosage: clean(m.dosage), frequency: clean(m.frequency), duration: clean(m.duration) }));
  if (normalized.some(m => !m.name || !m.dosage || !m.frequency || !m.duration)) return res.status(400).json({ message: "Complete all medicine fields" });
  const prescription = { id: uuid(), appointmentId, patientId: appointment.patientId, doctorId: req.user.id, diagnosis: clean(diagnosis), medicines: normalized, instructions: clean(instructions), followUpDate: clean(followUpDate), createdAt: new Date().toISOString() };
  db.prescriptions.push(prescription); appointment.status = "completed"; writeDb(db);
  res.status(201).json(prescription);
});
app.get("/api/prescriptions", authenticate, (req, res) => {
  const db = readDb();
  let rows = db.prescriptions;
  if (req.user.role === "patient") rows = rows.filter(p => p.patientId === req.user.id);
  if (req.user.role === "doctor") rows = rows.filter(p => p.doctorId === req.user.id);
  res.json(rows.map(p => ({ ...p, patientName: db.users.find(u => u.id === p.patientId)?.name || "Patient", doctorName: db.users.find(u => u.id === p.doctorId)?.name || "Doctor" })).sort((a,b) => new Date(b.createdAt)-new Date(a.createdAt)));
});

app.get("/api/admin/users", authenticate, allow("admin"), (req, res) => res.json(readDb().users.map(publicUser)));
app.patch("/api/admin/users/:id/role", authenticate, allow("admin"), (req, res) => {
  const { role } = req.body;
  if (!["patient","doctor","admin"].includes(role)) return res.status(400).json({ message: "Invalid role" });
  const db = readDb(), user = db.users.find(u => u.id === req.params.id);
  if (!user) return res.status(404).json({ message: "User not found" });
  if (user.id === req.user.id && role !== "admin") return res.status(400).json({ message: "You cannot remove your own admin role" });
  user.role = role; writeDb(db); res.json(publicUser(user));
});
app.use((err, _req, res, _next) => { console.error(err); res.status(500).json({ message: "Internal server error" }); });
const port = process.env.PORT || 5000;
app.listen(port, () => console.log(`CareConnect API running at http://localhost:${port}`));