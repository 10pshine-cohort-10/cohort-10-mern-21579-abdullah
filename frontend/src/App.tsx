import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { io } from "socket.io-client";
import AuthForm from "./AuthForm";
import {
  createNote,
  deleteNote,
  getCurrentUser,
  getNotes,
  logoutUser,
  updateNote,
} from "./api";
import RichTextContent from "./RichTextContent";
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
  const [isCreating, setIsCreating] = useState(false);
  const [originalFields, setOriginalFields] = useState<NoteFields | null>(null);
  const [checkingUser, setCheckingUser] = useState(true);
  const [loadingNotes, setLoadingNotes] = useState(false);
  const [importingNotes, setImportingNotes] = useState(false);
  const [exportingNotes, setExportingNotes] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const importInputRef = useRef<HTMLInputElement>(null);

  const hasUnsavedChanges =
    originalFields !== null &&
    (title !== originalFields.title || content !== originalFields.content);
  const visibleNotes = notes.filter((note) => {
    const searchText = `${note.title} ${note.content}`.toLowerCase();
    return searchText.includes(searchQuery.trim().toLowerCase());
  });

  useEffect(() => {
    let isActive = true;

    async function loadUserAndNotes() {
      try {
        const currentUser = await getCurrentUser();
        if (!isActive) return;

        setUser(currentUser);
        if (currentUser) {
          setLoadingNotes(true);
          const loadedNotes = await getNotes();
          setNotes(loadedNotes);

          if (loadedNotes.length === 0) {
            startNewNote();
          }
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

  useEffect(() => {
    if (!user) return;

    let isActive = true;
    const socket = io(undefined, { withCredentials: true });

    async function refreshNotes() {
      try {
        const currentNotes = await getNotes();
        if (isActive) setNotes(currentNotes);
      } catch (requestError) {
        if (isActive) setError(getErrorMessage(requestError));
      }
    }

    socket.on("notes:changed", () => {
      void refreshNotes();
    });

    return () => {
      isActive = false;
      socket.disconnect();
    };
  }, [user]);

  async function handleAuthenticated(authenticatedUser: AuthUser) {
    setUser(authenticatedUser);
    setError("");
    setLoadingNotes(true);

    try {
      const loadedNotes = await getNotes();
      setNotes(loadedNotes);

      if (loadedNotes.length === 0) {
        startNewNote();
      }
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
    setIsCreating(false);
  }

  function cancelEditing() {
    if (
      hasUnsavedChanges &&
      !window.confirm("Discard your unsaved changes?")
    ) {
      return;
    }

    setTitle("");
    setContent("");
    setEditingId(null);
    setOriginalFields({ title: "", content: "" });
    setIsCreating(true);
    setError("");
  }

  function startNewNote() {
    if (
      hasUnsavedChanges &&
      !window.confirm("Discard your unsaved changes?")
    ) {
      return;
    }

    setTitle("");
    setContent("");
    setEditingId(null);
    setOriginalFields({ title: "", content: "" });
    setIsCreating(true);
    setError("");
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
    setIsCreating(false);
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
      setSearchQuery("");
      resetForm();
      setError("");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  async function exportNotes() {
    if (notes.length === 0) return;

    setExportingNotes(true);
    setError("");

    try {
      const { createNotesWordExport } = await import("./note-file");
      const file = await createNotesWordExport(notes);
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `notes-${new Date().toISOString().slice(0, 10)}.docx`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setExportingNotes(false);
    }
  }

  async function importNotes(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    const importedNotes: Note[] = [];
    setImportingNotes(true);
    setError("");

    try {
      if (file.size > 5_000_000) {
        throw new Error("Choose a JSON file smaller than 5 MB.");
      }

      const { parseNotesImport } = await import("./note-file");
      const fields = parseNotesImport(await file.text());
      for (const noteFields of fields) {
        importedNotes.push(await createNote(noteFields));
      }
      setSearchQuery("");
    } catch (requestError) {
      const message = getErrorMessage(requestError);
      setError(
        importedNotes.length > 0
          ? `Imported ${importedNotes.length} notes before an error: ${message}`
          : message,
      );
    } finally {
      if (importedNotes.length > 0) {
        setNotes((currentNotes) => [...importedNotes, ...currentNotes]);
      }
      setImportingNotes(false);
      input.value = "";
    }
  }

  return (
    <div className={user ? "page page-workspace" : "page"}>
      <header className={`page-header ${user ? "workspace-header" : ""}`}>
        <div>
          <h1>Notes</h1>
          <p className="page-subtitle">A simple place to write things down.</p>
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

      <main className={user ? "workspace" : "auth-main"}>
        {checkingUser ? (
          <div className="app-loading" role="status">
            <span className="loading-line loading-line-short" />
            <span className="loading-line" />
            <span className="loading-line loading-line-medium" />
            <span className="visually-hidden">Checking your account...</span>
          </div>
        ) : user ? (
          <>
            <aside className="workspace-sidebar" aria-label="Notes navigation">
              <button
                className="new-note-button"
                type="button"
                onClick={startNewNote}
              >
                + New note
              </button>

              <label className="visually-hidden" htmlFor="note-search">
                Search notes
              </label>
              <input
                id="note-search"
                className="search-input"
                type="search"
                placeholder="Search by title or content"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
              />

              <button
                className="nav-item nav-item-active"
                type="button"
                aria-current="page"
                onClick={() => setSearchQuery("")}
              >
                <span>All notes</span>
                <span className="nav-count">{notes.length}</span>
              </button>

              <div className="sidebar-file-actions">
                <button
                  className="nav-item"
                  type="button"
                  onClick={() => void exportNotes()}
                  disabled={notes.length === 0 || exportingNotes}
                >
                  {exportingNotes
                    ? "Preparing Word document..."
                    : "Export Word document"}
                </button>
                <button
                  className="nav-item"
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  disabled={importingNotes}
                >
                  {importingNotes ? "Importing..." : "Import JSON"}
                </button>
                <input
                  ref={importInputRef}
                  className="visually-hidden"
                  type="file"
                  accept="application/json,.json"
                  aria-label="Import notes file"
                  onChange={(event) => void importNotes(event)}
                />
              </div>
            </aside>

            <section className="notes-pane" aria-labelledby="notes-title">
              <div className="notes-pane-heading">
                <h2 id="notes-title">Notes</h2>
                <span
                  className="note-count"
                  aria-label={`${visibleNotes.length} notes`}
                >
                  {visibleNotes.length}
                </span>
              </div>

              {loadingNotes ? (
                <div className="notes-loading" role="status">
                  <span className="loading-line" />
                  <span className="loading-line loading-line-medium" />
                  <span className="loading-line loading-line-short" />
                  <span className="visually-hidden">Loading notes...</span>
                </div>
              ) : notes.length === 0 ? (
                <p className="list-message">No notes yet.</p>
              ) : visibleNotes.length === 0 ? (
                <p className="list-message">No notes match your search.</p>
              ) : (
                <ul className="notes-list">
                  {visibleNotes.map((note) => (
                    <li className="note-list-item" key={note.id}>
                      <button
                        className={`note-list-button ${
                          editingId === note.id ? "note-list-button-active" : ""
                        }`}
                        type="button"
                        aria-label={`Open ${note.title || "Untitled note"}`}
                        aria-pressed={editingId === note.id}
                        onClick={() => startEditing(note)}
                      >
                        <span className="note-list-title">
                          {note.title || "Untitled note"}
                        </span>
                        <div className="note-list-preview">
                          {note.content ? (
                            <RichTextContent value={note.content} />
                          ) : (
                            "No content"
                          )}
                        </div>
                        <span className="note-date">
                          Updated {new Date(note.updatedAt).toLocaleDateString()}
                        </span>
                      </button>
                      <div className="note-item-actions">
                        <button
                          className="button-quiet button-delete"
                          type="button"
                          onClick={() => void handleDelete(note)}
                        >
                          Delete
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="editor-pane" aria-label="Note editor">
              {error && (
                <p className="error-message" role="alert">
                  {error}
                </p>
              )}

              {isCreating || editingId ? (
                <section
                  className="note-form-section"
                  aria-labelledby="form-title"
                >
                  <form onSubmit={handleSubmit}>
                    <div className="editor-form-heading">
                      <h2 id="form-title">
                        {editingId ? "Edit note" : "New note"}
                      </h2>
                      <div className="form-actions">
                        <button type="submit" disabled={saving}>
                          {saving
                            ? "Saving..."
                            : editingId
                              ? "Save changes"
                              : "Save note"}
                        </button>
                        <button
                          className="button-secondary"
                          type="button"
                          onClick={cancelEditing}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>

                    <div className="field-group">
                      <label htmlFor="note-title">Title</label>
                      <input
                        className="note-title-input"
                        id="note-title"
                        maxLength={200}
                        value={title}
                        onChange={(event) => setTitle(event.target.value)}
                        placeholder="Note title"
                      />
                    </div>

                    <RichTextEditor value={content} onChange={setContent} />
                  </form>
                </section>
              ) : notes.length === 0 ? (
                <div className="empty-state">
                  <h2>Start with your first note</h2>
                  <p>Write down something you want to remember.</p>
                  <button type="button" onClick={startNewNote}>
                    New note
                  </button>
                </div>
              ) : (
                <div className="empty-state">
                  <h2>Select a note</h2>
                  <p>Choose a note from the list or create a new one.</p>
                  <button type="button" onClick={startNewNote}>
                    New note
                  </button>
                </div>
              )}
            </section>
          </>
        ) : (
          <div className="auth-content">
            {error && (
              <p className="error-message" role="alert">
                {error}
              </p>
            )}
            <AuthForm onAuthenticated={handleAuthenticated} />
          </div>
        )}
      </main>
    </div>
  );
}
