import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import AuthForm from "./AuthForm";
import {
  ApiError,
  createNote,
  deleteNote,
  getCurrentUser,
  getNotes,
  logoutUser,
  updateNote,
} from "./api";
import RichTextContent, {
  richTextDocumentToPlainText,
} from "./RichTextContent";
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
  const [exportingNotes, setExportingNotes] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const sessionGenerationRef = useRef(0);
  const editorSessionRef = useRef(0);
  const editorRevisionRef = useRef(0);
  const editorFieldsRef = useRef({ title: "", content: "" });

  const hasUnsavedChanges =
    originalFields !== null &&
    (title !== originalFields.title || content !== originalFields.content);
  const normalizedSearchQuery = searchQuery
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  const visibleNotes = notes.filter((note) => {
    const searchText = `${note.title} ${richTextDocumentToPlainText(
      note.content,
    )}`
      .toLowerCase()
      .replace(/\s+/g, " ");
    return searchText.includes(normalizedSearchQuery);
  });

  useEffect(() => {
    let isActive = true;
    const requestGeneration = sessionGenerationRef.current;

    async function loadUserAndNotes() {
      try {
        const currentUser = await getCurrentUser();
        if (!isActive || requestGeneration !== sessionGenerationRef.current) {
          return;
        }

        setUser(currentUser);
        if (currentUser) {
          setLoadingNotes(true);
          const editorRevision = editorRevisionRef.current;
          const loadedNotes = await getNotes();
          if (
            !isActive ||
            requestGeneration !== sessionGenerationRef.current
          ) {
            return;
          }

          setNotes(loadedNotes);

          if (
            loadedNotes.length === 0 &&
            editorRevisionRef.current === editorRevision
          ) {
            startNewNote();
          }
        }
      } catch (requestError) {
        if (isActive) reportRequestError(requestError, requestGeneration);
      } finally {
        if (
          isActive &&
          requestGeneration === sessionGenerationRef.current
        ) {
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
    const requestGeneration = ++sessionGenerationRef.current;
    editorSessionRef.current += 1;
    editorRevisionRef.current += 1;
    editorFieldsRef.current = { title: "", content: "" };

    setUser(authenticatedUser);
    setNotes([]);
    setTitle("");
    setContent("");
    setEditingId(null);
    setIsCreating(false);
    setOriginalFields(null);
    setSearchQuery("");
    setError("");
    setLoadingNotes(true);
    const editorRevision = editorRevisionRef.current;

    try {
      const loadedNotes = await getNotes();
      if (requestGeneration !== sessionGenerationRef.current) return;

      setNotes(loadedNotes);

      if (
        loadedNotes.length === 0 &&
        editorRevisionRef.current === editorRevision
      ) {
        startNewNote();
      }
    } catch (requestError) {
      reportRequestError(requestError, requestGeneration);
    } finally {
      if (requestGeneration === sessionGenerationRef.current) {
        setLoadingNotes(false);
      }
    }
  }

  function resetForm() {
    editorSessionRef.current += 1;
    editorRevisionRef.current += 1;
    editorFieldsRef.current = { title: "", content: "" };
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

    beginEditorSession("", "", null, true);
    setError("");
  }

  function startNewNote() {
    if (
      hasUnsavedChanges &&
      !window.confirm("Discard your unsaved changes?")
    ) {
      return;
    }

    beginEditorSession("", "", null, true);
    setError("");
  }

  function startEditing(note: Note) {
    if (
      hasUnsavedChanges &&
      !window.confirm("Discard your unsaved changes?")
    ) {
      return;
    }

    beginEditorSession(note.title, note.content, note.id, false);
    setError("");
  }

  function beginEditorSession(
    nextTitle: string,
    nextContent: string,
    nextEditingId: string | null,
    nextIsCreating: boolean,
  ) {
    editorSessionRef.current += 1;
    editorRevisionRef.current += 1;
    editorFieldsRef.current = { title: nextTitle, content: nextContent };
    setTitle(nextTitle);
    setContent(nextContent);
    setEditingId(nextEditingId);
    setOriginalFields({ title: nextTitle, content: nextContent });
    setIsCreating(nextIsCreating);
  }

  function updateTitle(nextTitle: string) {
    editorRevisionRef.current += 1;
    editorFieldsRef.current = { ...editorFieldsRef.current, title: nextTitle };
    setTitle(nextTitle);
  }

  function updateContent(nextContent: string) {
    editorRevisionRef.current += 1;
    editorFieldsRef.current = { ...editorFieldsRef.current, content: nextContent };
    setContent(nextContent);
  }

  function clearSignedInWorkspace() {
    resetForm();
    setUser(null);
    setNotes([]);
    setSearchQuery("");
    setCheckingUser(false);
    setLoadingNotes(false);
    setExportingNotes(false);
    setSaving(false);
  }

  function reportRequestError(
    requestError: unknown,
    requestGeneration: number,
  ) {
    if (requestGeneration !== sessionGenerationRef.current) return;

    if (requestError instanceof ApiError && requestError.status === 401) {
      sessionGenerationRef.current += 1;
      clearSignedInWorkspace();
    }

    setError(getErrorMessage(requestError));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const requestGeneration = sessionGenerationRef.current;
    const editorSession = editorSessionRef.current;
    const submittedTitle = title;
    const submittedContent = content;
    const submittedFields = { title: title.trim(), content };
    const submittedEditingId = editingId;

    setSaving(true);
    setError("");

    try {
      const savedNote = submittedEditingId
        ? await updateNote(submittedEditingId, submittedFields)
        : await createNote(submittedFields);

      if (requestGeneration !== sessionGenerationRef.current) return;

      setNotes((currentNotes) => [
        savedNote,
        ...currentNotes.filter((note) => note.id !== savedNote.id),
      ]);

      if (editorSessionRef.current === editorSession) {
        const editorStillMatchesSubmission =
          editorFieldsRef.current.title === submittedTitle &&
          editorFieldsRef.current.content === submittedContent;

        if (editorStillMatchesSubmission) {
          resetForm();
        } else {
          setEditingId(savedNote.id);
          setIsCreating(false);
          setOriginalFields(submittedFields);
        }
      }
    } catch (requestError) {
      reportRequestError(requestError, requestGeneration);
    } finally {
      if (requestGeneration === sessionGenerationRef.current) {
        setSaving(false);
      }
    }
  }

  async function handleDelete(note: Note) {
    if (!window.confirm("Delete this note?")) return;

    const requestGeneration = sessionGenerationRef.current;
    const editorSession = editorSessionRef.current;
    const wasEditingDeletedNote = editingId === note.id;
    setError("");

    try {
      await deleteNote(note.id);
      if (requestGeneration !== sessionGenerationRef.current) return;

      setNotes((currentNotes) =>
        currentNotes.filter((currentNote) => currentNote.id !== note.id),
      );

      if (
        wasEditingDeletedNote &&
        editorSessionRef.current === editorSession
      ) {
        resetForm();
      }
    } catch (requestError) {
      reportRequestError(requestError, requestGeneration);
    }
  }

  async function handleLogout() {
    if (
      hasUnsavedChanges &&
      !window.confirm("Discard your unsaved changes and log out?")
    ) {
      return;
    }

    const previousWorkspace = {
      user,
      notes,
      title,
      content,
      editingId,
      isCreating,
      originalFields,
      searchQuery,
      loadingNotes,
    };
    const requestGeneration = ++sessionGenerationRef.current;

    clearSignedInWorkspace();
    setError("");

    try {
      await logoutUser();
    } catch (requestError) {
      if (requestGeneration !== sessionGenerationRef.current) return;

      if (requestError instanceof ApiError && requestError.status === 401) {
        reportRequestError(requestError, requestGeneration);
        return;
      }

      editorSessionRef.current += 1;
      editorRevisionRef.current += 1;
      editorFieldsRef.current = {
        title: previousWorkspace.title,
        content: previousWorkspace.content,
      };
      setUser(previousWorkspace.user);
      setNotes(previousWorkspace.notes);
      setTitle(previousWorkspace.title);
      setContent(previousWorkspace.content);
      setEditingId(previousWorkspace.editingId);
      setIsCreating(previousWorkspace.isCreating);
      setOriginalFields(previousWorkspace.originalFields);
      setSearchQuery(previousWorkspace.searchQuery);
      setError(getErrorMessage(requestError));

      if (previousWorkspace.loadingNotes && previousWorkspace.user) {
        setLoadingNotes(true);
        const editorRevision = editorRevisionRef.current;

        try {
          const loadedNotes = await getNotes();
          if (requestGeneration !== sessionGenerationRef.current) return;

          setNotes(loadedNotes);
          if (
            loadedNotes.length === 0 &&
            editorRevisionRef.current === editorRevision
          ) {
            startNewNote();
          }
        } catch (loadError) {
          reportRequestError(loadError, requestGeneration);
        } finally {
          if (requestGeneration === sessionGenerationRef.current) {
            setLoadingNotes(false);
          }
        }
      }
    }
  }

  async function exportNotes() {
    if (notes.length === 0) return;

    const requestGeneration = sessionGenerationRef.current;
    setExportingNotes(true);
    setError("");

    try {
      const { createNotesWordExport } = await import("./word-export");
      const file = await createNotesWordExport(notes);
      if (requestGeneration !== sessionGenerationRef.current) return;

      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `notes-${new Date().toISOString().slice(0, 10)}.docx`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (requestError) {
      if (requestGeneration === sessionGenerationRef.current) {
        setError(getErrorMessage(requestError));
      }
    } finally {
      if (requestGeneration === sessionGenerationRef.current) {
        setExportingNotes(false);
      }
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
          <p>Checking your account...</p>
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

              <label className="search-label" htmlFor="note-search">
                Search
              </label>
              <input
                id="note-search"
                className="search-input"
                type="search"
                placeholder="Search notes"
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
              </div>
            </aside>

            <section className="notes-pane" aria-labelledby="notes-title">
              <div className="notes-pane-heading">
                <h2 id="notes-title">Notes</h2>
                <span className="note-count">{visibleNotes.length}</span>
              </div>

              {loadingNotes ? (
                <p className="list-message">Loading notes...</p>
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
                          className="button-quiet"
                          type="button"
                          onClick={() => startEditing(note)}
                        >
                          Edit
                        </button>
                        <button
                          className="button-quiet"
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

                    <label htmlFor="note-title">Title</label>
                    <input
                      className="note-title-input"
                      id="note-title"
                      maxLength={200}
                      value={title}
                      onChange={(event) => updateTitle(event.target.value)}
                      placeholder="Note title"
                    />

                    <RichTextEditor value={content} onChange={updateContent} />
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
