import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import { v4 as uuid } from "uuid";

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(here, "../data");
const dbFile = path.join(dataDir, "db.json");
fs.mkdirSync(dataDir, { recursive: true });

function seed() {
  const passwordHash = bcrypt.hashSync("Password123!", 10);
  const now = new Date().toISOString();
  return {
    users: [
      { id: "u-admin", name: "System Admin", email: "admin@careconnect.test", passwordHash, role: "admin", phone: "9000000001", createdAt: now },
      { id: "u-doctor", name: "Dr. Aditi Sharma", email: "doctor@careconnect.test", passwordHash, role: "doctor", phone: "9000000002", specialty: "General Physician", qualification: "MBBS, MD", experience: 8, createdAt: now },
      { id: "u-patient", name: "Rahul Verma", email: "patient@careconnect.test", passwordHash, role: "patient", phone: "9000000003", createdAt: now }
    ],
    appointments: [],
    prescriptions: []
  };
}
if (!fs.existsSync(dbFile)) fs.writeFileSync(dbFile, JSON.stringify(seed(), null, 2));
export function readDb() { return JSON.parse(fs.readFileSync(dbFile, "utf8")); }
export function writeDb(db) { fs.writeFileSync(dbFile, JSON.stringify(db, null, 2)); }
export const makeId = () => uuid();
export function publicUser(user) {
  const { passwordHash, ...safe } = user;
  return safe;
}