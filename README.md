# Notes App

Full-stack notes application using React, Node.js, TypeScript, and PostgreSQL.

## Database setup

The backend uses Prisma with PostgreSQL. Install PostgreSQL locally and create a database named `notes_app`. Prisma 7 needs Node.js 22.12 or newer on Node 22, or Node.js 24.

```powershell
Copy-Item backend/.env.example backend/.env
# Edit backend/.env and replace the password placeholder with your local PostgreSQL connection details.
Set-Location backend
npm install
npm run db:generate
npm run db:migrate
npm run build
npm start
```

## Notes API

The single-user API is available at `http://localhost:3000/api/notes` while the backend is running.

| Method   | Path             | Purpose                                           |
| -------- | ---------------- | ------------------------------------------------- |
| `GET`    | `/api/notes`     | List notes, newest updated first                  |
| `POST`   | `/api/notes`     | Create a note with optional `title` and `content` |
| `GET`    | `/api/notes/:id` | Get one note                                      |
| `PATCH`  | `/api/notes/:id` | Update a note's `title` or `content`              |
| `DELETE` | `/api/notes/:id` | Delete a note                                     |

Run the backend checks with `npm test` from the `backend/` directory.

## PostgreSQL integration tests

The integration tests use the real Prisma repositories. Point them at a separate PostgreSQL database whose name ends in `_test`; the test cleanup removes only the users created by each test.

```powershell
$env:TEST_DATABASE_URL = "postgresql://postgres:your_password@localhost:5432/notes_app_test?schema=public"
$env:DATABASE_URL = $env:TEST_DATABASE_URL
npm run db:migrate
npm run test:integration
```

Run these commands from `backend/`. The regular `npm test` suite continues to use in-memory repositories.

## Layout

- `backend/` — Node.js and TypeScript API/database code
- `frontend/` — React application, to be added in a later milestone
