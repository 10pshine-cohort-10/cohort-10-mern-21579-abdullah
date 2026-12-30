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

## Layout

- `backend/` — Node.js and TypeScript API/database code
- `frontend/` — React frontend application

## SonarQube

The GitHub Actions workflow scans pull requests and pushes to `main`. Add `SONAR_HOST_URL` and `SONAR_TOKEN` as repository Actions secrets, and create a SonarQube project with the key in `sonar-project.properties` before enabling the check.
