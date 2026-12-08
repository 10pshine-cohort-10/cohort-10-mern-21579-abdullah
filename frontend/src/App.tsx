import { useEffect, useState, type FormEvent } from "react";
import { createNote, deleteNote, getNotes, updateNote } from "./api";
import type { Note } from "./types";

export default function App() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let isActive = true;

    getNotes()
      .then((loadedNotes) => {
        if (isActive) {
          setNotes(loadedNotes);
        }
      })
      .catch((requestError: unknown) => {
        if (isActive) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Could not load notes.",
          );
        }
      })
      .finally(() => {
        if (isActive) {
          setLoading(false);
        }
      });

    return () => {
      isActive = false;
    };
  }, []);

  function resetForm() {
    setTitle("");
    setContent("");
    setEditingId(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");

    try {
      const fields = { title: title.trim(), content };
      const savedNote = editingId
        ? await updateNote(editingId, fields)
        : await createNote(fields);

      setNotes((currentNotes) => [
        savedNote,
        ...currentNotes.filter((note) => note.id !== savedNote.id),
      ]);
      resetForm();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not save this note.",
      );
    } finally {
      setSaving(false);
    }
  }

  function startEditing(note: Note) {
    setTitle(note.title);
    setContent(note.content);
    setEditingId(note.id);
    setError("");
  }

  async function handleDelete(note: Note) {
    if (!window.confirm("Delete this note?")) {
      return;
    }

    setError("");

    try {
      await deleteNote(note.id);
      setNotes((currentNotes) =>
        currentNotes.filter((currentNote) => currentNote.id !== note.id),
      );

      if (editingId === note.id) {
        resetForm();
      }
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not delete this note.",
      );
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <h1>Notes</h1>
        <p>A simple place to write things down.</p>
      </header>

      <main>
        <section className="note-form-section" aria-labelledby="form-title">
          <h2 id="form-title">{editingId ? "Edit note" : "New note"}</h2>

          <form onSubmit={handleSubmit}>
            <label htmlFor="note-title">Title</label>
            <input
              id="note-title"
              maxLength={200}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Note title"
            />

            <label htmlFor="note-content">Note</label>
            <textarea
              id="note-content"
              rows={5}
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder="Write something..."
            />

            <div className="form-actions">
              <button type="submit" disabled={saving}>
                {saving ? "Saving..." : editingId ? "Save changes" : "Add note"}
              </button>
              {editingId && (
                <button
                  className="button-secondary"
                  type="button"
                  onClick={resetForm}
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>

        <section className="notes-section" aria-labelledby="notes-title">
          <h2 id="notes-title">Your notes</h2>

          {error && (
            <p className="error-message" role="alert">
              {error}
            </p>
          )}
          {loading ? (
            <p>Loading notes...</p>
          ) : notes.length === 0 ? (
            <p>You don’t have any notes yet.</p>
          ) : (
            <div className="notes-list">
              {notes.map((note) => (
                <article className="note-card" key={note.id}>
                  <h3>{note.title || "Untitled note"}</h3>
                  <p className="note-content">{note.content}</p>
                  <p className="note-date">
                    Updated {new Date(note.updatedAt).toLocaleString()}
                  </p>
                  <div className="note-actions">
                    <button
                      className="button-secondary"
                      type="button"
                      onClick={() => startEditing(note)}
                    >
                      Edit
                    </button>
                    <button
                      className="button-secondary"
                      type="button"
                      onClick={() => void handleDelete(note)}
                    >
                      Delete
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
