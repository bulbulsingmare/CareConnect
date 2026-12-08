# CareConnect — Role-based Healthcare Appointment & e-Prescription System

A runnable full-stack starter project:
- React + Vite frontend
- Node.js + Express REST API
- JWT authentication and role-based access control
- Patient appointment booking and cancellation
- Doctor appointment management and e-prescription creation
- Admin dashboard, user management and appointment oversight
- Persistent JSON-file database (no database server/native build required)

## Requirements
- Node.js 18+ (20+ recommended)
- npm

## Run locally
```bash
npm install
npm run dev
```
Frontend: http://localhost:5173  
API: http://localhost:5000/api  
Health check: http://localhost:5000/api/health

The server creates `server/data/db.json` automatically and seeds demo accounts on first run.

## Demo accounts
All demo passwords: `Password123!`
| Role | Email |
|---|---|
| Admin | admin@careconnect.test |
| Doctor | doctor@careconnect.test |
| Patient | patient@careconnect.test |

## Main REST endpoints
- `POST /api/auth/login`
- `POST /api/auth/register` (patient self-registration)
- `GET /api/auth/me`
- `GET /api/doctors`
- `GET /api/appointments` (role-filtered)
- `POST /api/appointments` (patient)
- `PATCH /api/appointments/:id/status` (doctor/admin)
- `DELETE /api/appointments/:id` (patient owner/admin)
- `POST /api/prescriptions` (doctor)
- `GET /api/prescriptions` (patient sees own; doctor sees authored; admin sees all)
- `GET /api/admin/users` (admin)
- `PATCH /api/admin/users/:id/role` (admin)

## Notes
This is an educational/demo application, not a production clinical system. Do not enter real patient data. Before production use, replace JSON storage with a transactional database, add audit logging, rate limiting, email/OTP verification, secure deployment, backups, consent workflows, and jurisdiction-specific privacy/security controls. E-prescriptions here are not legally valid prescriptions.
