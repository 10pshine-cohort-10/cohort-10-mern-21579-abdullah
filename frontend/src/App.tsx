import { useEffect, useState, type FormEvent } from "react";
import AuthForm from "./AuthForm";
import {
  createNote,
  deleteNote,
  getCurrentUser,
  getNotes,
  logoutUser,
  updateNote,
} from "./api";
import MarkdownContent from "./MarkdownContent";
import RichTextEditor from "./RichTextEditor";
import type { AuthUser, Note, NoteFields } from "./types";

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [originalFields, setOriginalFields] = useState<NoteFields | null>(null);
  const [checkingUser, setCheckingUser] = useState(true);
  const [loadingNotes, setLoadingNotes] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const hasUnsavedChanges =
    editingId !== null &&
    originalFields !== null &&
    (title !== originalFields.title || content !== originalFields.content);

  useEffect(() => {
    let isActive = true;

    async function loadUserAndNotes() {
      try {
        const currentUser = await getCurrentUser();
        if (!isActive) return;

        setUser(currentUser);
        if (currentUser) {
          setLoadingNotes(true);
          setNotes(await getNotes());
        }
      } catch (requestError) {
        if (isActive) setError(getErrorMessage(requestError));
      } finally {
        if (isActive) {
          setCheckingUser(false);
          setLoadingNotes(false);
        }
      }
    }

    void loadUserAndNotes();
    return () => {
      isActive = false;
    };
  }, []);

  async function handleAuthenticated(authenticatedUser: AuthUser) {
    setUser(authenticatedUser);
    setError("");
    setLoadingNotes(true);

    try {
      setNotes(await getNotes());
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoadingNotes(false);
    }
  }

  function resetForm() {
    setTitle("");
    setContent("");
    setEditingId(null);
    setOriginalFields(null);
  }

  function cancelEditing() {
    if (
      hasUnsavedChanges &&
      !window.confirm("Discard your unsaved changes?")
    ) {
      return;
    }
    resetForm();
  }

  function startEditing(note: Note) {
    if (
      hasUnsavedChanges &&
      !window.confirm("Discard your unsaved changes?")
    ) {
      return;
    }

    setTitle(note.title);
    setContent(note.content);
    setEditingId(note.id);
    setOriginalFields({ title: note.title, content: note.content });
    setError("");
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
      setError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(note: Note) {
    if (!window.confirm("Delete this note?")) return;

    setError("");

    try {
      await deleteNote(note.id);
      setNotes((currentNotes) =>
        currentNotes.filter((currentNote) => currentNote.id !== note.id),
      );

      if (editingId === note.id) resetForm();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  async function handleLogout() {
    try {
      await logoutUser();
      setUser(null);
      setNotes([]);
      resetForm();
      setError("");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Notes</h1>
          <p>A simple place to write things down.</p>
        </div>
        {user && (
          <div className="user-actions">
            <span>{user.email}</span>
            <button className="button-secondary" onClick={handleLogout}>
              Log out
            </button>
          </div>
        )}
      </header>

      <main>
        {checkingUser ? (
          <p>Checking your account...</p>
        ) : user ? (
          <>
            {error && (
              <p className="error-message" role="alert">
                {error}
              </p>
            )}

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

                <RichTextEditor value={content} onChange={setContent} />

                <div className="form-actions">
                  <button type="submit" disabled={saving}>
                    {saving
                      ? "Saving..."
                      : editingId
                        ? "Save changes"
                        : "Add note"}
                  </button>
                  {editingId && (
                    <button
                      className="button-secondary"
                      type="button"
                      onClick={cancelEditing}
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            </section>

            <section className="notes-section" aria-labelledby="notes-title">
              <h2 id="notes-title">Your notes</h2>

              {loadingNotes ? (
                <p>Loading notes...</p>
              ) : notes.length === 0 ? (
                <p>You don&apos;t have any notes yet.</p>
              ) : (
                <div className="notes-list">
                  {notes.map((note) => (
                    <article className="note-card" key={note.id}>
                      <h3>{note.title || "Untitled note"}</h3>
                      <MarkdownContent value={note.content} />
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
          </>
        ) : (
          <>
            {error && (
              <p className="error-message" role="alert">
                {error}
              </p>
            )}
            <AuthForm onAuthenticated={handleAuthenticated} />
          </>
        )}
      </main>
    </div>
  );
}
