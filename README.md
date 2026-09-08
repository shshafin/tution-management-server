# Tutorliy tuition management backend

TypeScript/Express API for Tutorliy — authentication, tutor applications, job posts, payments-related endpoints, and location-aware matching workflows backed by MongoDB.

## What I worked on

Backend implementation for Tutorliy product flows in this repository (auth, tutor/job workflows, geospatial location indexes, and related API modules). This is not a claim of sole product ownership or unverified business outcomes.

Public proof boundary: [Tutorliy case study](https://shafinsadnan.com/case-studies/tutorliy-smart-tuition-matching)

## Core functionality

- Auth and role-aware access helpers
- Tutor application and user modules
- Job post workflows with location/coordinates support
- MongoDB `2dsphere` indexes for location queries
- OTP, packages, payments, admin stats, and support-ticket modules present in `src/app/modules`

## Tech

- Node.js
- TypeScript
- Express
- MongoDB / Mongoose
- JWT auth helpers
- Nodemailer / SMTP configuration via environment variables

## Architecture / implementation notes

- Modular routes under `src/app/modules`
- Central routing in `src/app/routes`
- Config loaded from environment variables (see `.env.example`)

## Running locally

```bash
npm install
cp .env.example .env
# fill placeholders in .env — never commit real secrets
npm run start:dev
```

Other scripts:

```bash
npm run build
npm start
```

## Related proof

- Case study: https://shafinsadnan.com/case-studies/tutorliy-smart-tuition-matching
