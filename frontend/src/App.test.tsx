import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TextEncoder } from "util";
import { io } from "socket.io-client";
import App from "./App";
import { parseRichTextDocument } from "./RichTextContent";
import { createNotesWordExport } from "./word-export";

jest.mock("socket.io-client", () => ({ io: jest.fn() }));

if (typeof globalThis.TextEncoder === "undefined") {
  Object.defineProperty(globalThis, "TextEncoder", { value: TextEncoder });
}

const socketMock = {
  on: jest.fn(),
  disconnect: jest.fn(),
};

const currentUser = { id: "user-1", email: "person@example.com" };
const firstNote = {
  id: "note-1",
  title: "First note",
  content: "A little reminder",
  createdAt: "2026-12-08T12:00:00.000Z",
  updatedAt: "2026-12-08T12:00:00.000Z",
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

describe("Word document export", () => {
  it("exports notes to a Word document", async () => {
    const richNote = {
      ...firstNote,
      content: JSON.stringify({
        format: "notes-rich-text",
        version: 1,
        fontSize: 18,
        alignment: "left",
        blocks: [
          { type: "heading", runs: [{ text: "A heading", bold: true }] },
          { type: "list-item", listType: "bullets", runs: [{ text: "A task" }] },
        ],
      }),
    };
    const exported = await createNotesWordExport([richNote]);

    expect(exported.type).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(exported.size).toBeGreaterThan(0);
  });

});

function response(status: number, body?: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

function mockSignedIn(notes = [firstNote]) {
  const fetchMock = global.fetch as jest.Mock;
  fetchMock
    .mockResolvedValueOnce(response(200, { user: currentUser }))
    .mockResolvedValueOnce(response(200, notes));
  return fetchMock;
}

describe("Notes app", () => {
  beforeEach(() => {
    global.fetch = jest.fn();
    jest.spyOn(window, "confirm").mockReturnValue(true);
    socketMock.on.mockReset();
    socketMock.disconnect.mockReset();
    jest.mocked(io).mockReset();
    jest
      .mocked(io)
      .mockReturnValue(socketMock as unknown as ReturnType<typeof io>);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("shows notes loaded for the signed-in user", async () => {
    mockSignedIn();
    render(<App />);

    expect(await screen.findByText("First note")).toBeInTheDocument();
    expect(screen.getByText("A little reminder")).toBeInTheDocument();
    expect(screen.getByText("person@example.com")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Export Word document" }),
    ).toBeEnabled();
    expect(
      screen.queryByRole("button", { name: "Import JSON" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Note editor" }),
    ).toBeInTheDocument();
  });

  it("refreshes notes when another session changes them", async () => {
    const fetchMock = mockSignedIn();
    fetchMock.mockResolvedValueOnce(
      response(200, [{ ...firstNote, title: "Updated by another session" }]),
    );

    const { unmount } = render(<App />);
    expect(await screen.findByText("First note")).toBeInTheDocument();
    expect(io).toHaveBeenCalledWith(undefined, { withCredentials: true });
    expect(socketMock.on).toHaveBeenCalledWith(
      "notes:changed",
      expect.any(Function),
    );

    const onNotesChanged = socketMock.on.mock.calls[0][1] as () => void;
    onNotesChanged();

    expect(
      await screen.findByText("Updated by another session"),
    ).toBeInTheDocument();
    unmount();
    expect(socketMock.disconnect).toHaveBeenCalled();
  });

  it("signs up and loads the user's notes", async () => {
    const fetchMock = global.fetch as jest.Mock;
    fetchMock
      .mockResolvedValueOnce(response(401, { error: "Please log in." }))
      .mockResolvedValueOnce(response(201, { user: currentUser }))
      .mockResolvedValueOnce(response(200, []));

    render(<App />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Create an account" }),
    );
    expect(screen.getByText("Use at least 8 characters.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: currentUser.email },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "correct-horse-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));

    expect(
      await screen.findByRole("heading", { name: "New note" }),
    ).toBeInTheDocument();
    expect(fetchMock.mock.calls[1][0]).toBe("/api/auth/register");
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      email: currentUser.email,
      password: "correct-horse-1",
    });
    expect(fetchMock.mock.calls[2][0]).toBe("/api/notes");
  });

  it("shows the API message when sign-up fails", async () => {
    const fetchMock = global.fetch as jest.Mock;
    fetchMock
      .mockResolvedValueOnce(response(401, { error: "Please log in." }))
      .mockResolvedValueOnce(response(409, { error: "Email is already used." }));

    render(<App />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Create an account" }),
    );
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: currentUser.email },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "correct-horse-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Email is already used.",
    );
  });

  it("logs in and loads the user's private notes", async () => {
    const fetchMock = global.fetch as jest.Mock;
    fetchMock
      .mockResolvedValueOnce(response(401, { error: "Please log in." }))
      .mockResolvedValueOnce(response(200, { user: currentUser }))
      .mockResolvedValueOnce(response(200, [firstNote]));

    render(<App />);
    fireEvent.change(await screen.findByLabelText("Email"), {
      target: { value: currentUser.email },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "correct-horse-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByText("First note")).toBeInTheDocument();
    expect(fetchMock.mock.calls[1][0]).toBe("/api/auth/login");
    expect(fetchMock.mock.calls[2][0]).toBe("/api/notes");
  });

  it("edits and saves note title and rich text", async () => {
    const fetchMock = mockSignedIn();
    const richContent = JSON.stringify({
      format: "notes-rich-text",
      version: 1,
      fontSize: 24,
      alignment: "center",
      blocks: [
        {
          type: "paragraph",
          runs: [{ text: "Updated text", bold: true }],
        },
      ],
    });
    const updatedNote = {
      ...firstNote,
      title: "Updated note",
      content: richContent,
      updatedAt: "2026-12-09T12:00:00.000Z",
    };
    fetchMock.mockResolvedValueOnce(response(200, updatedNote));

    render(<App />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Open First note" }),
    );
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Updated note" },
    });

    const editor = screen.getByRole("textbox", { name: "Note" });
    const textNode = editor.querySelector("p")?.firstChild;
    expect(textNode).not.toBeNull();

    const selectionRange = document.createRange();
    selectionRange.setStart(textNode!, 0);
    selectionRange.setEnd(textNode!, 8);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(selectionRange);
    fireEvent.click(screen.getByRole("button", { name: "Bold" }));

    expect(editor.querySelector("strong")).toHaveTextContent("A little");
    editor.innerHTML = "<p><strong>Updated text</strong></p>";
    fireEvent.input(editor);
    fireEvent.change(screen.getByLabelText("Font size"), {
      target: { value: "24" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Align center" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Updated note")).toBeInTheDocument();
    expect(screen.getByText("Updated text").tagName).toBe("STRONG");
    expect(fetchMock.mock.calls[2][0]).toBe("/api/notes/note-1");
    expect(fetchMock.mock.calls[2][1].method).toBe("PATCH");
    const requestBody = JSON.parse(fetchMock.mock.calls[2][1].body);
    expect(requestBody.title).toBe("Updated note");
    expect(parseRichTextDocument(requestBody.content)).toMatchObject({
      fontSize: 24,
      alignment: "center",
      blocks: [
        { type: "paragraph", runs: [{ text: "Updated text", bold: true }] },
      ],
    });
  });

  it("asks before discarding unsaved note changes", async () => {
    mockSignedIn();
    render(<App />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Open First note" }),
    );
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Unsaved title" },
    });

    const confirmMock = jest.mocked(window.confirm);
    confirmMock.mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByLabelText("Title")).toHaveValue("Unsaved title");

    confirmMock.mockReturnValueOnce(true);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "New note" }),
      ).toBeInTheDocument(),
    );
    expect(screen.getByLabelText("Title")).toHaveValue("");
  });

  it("does not show notes until the current user is authenticated", async () => {
    const fetchMock = global.fetch as jest.Mock;
    fetchMock.mockResolvedValueOnce(
      response(401, { error: "Please log in to continue." }),
    );

    render(<App />);

    expect(
      await screen.findByRole("heading", { name: "Log in" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Your notes" })).toBeNull();
  });

  it("searches visible rich-text text rather than serialized metadata", async () => {
    const richNote = {
      ...firstNote,
      content: JSON.stringify({
        format: "notes-rich-text",
        version: 1,
        fontSize: 24,
        alignment: "center",
        blocks: [
          {
            type: "paragraph",
            runs: [{ text: "hello ", bold: true }, { text: "world" }],
          },
        ],
      }),
    };
    mockSignedIn([richNote]);
    render(<App />);

    const search = await screen.findByRole("searchbox", { name: "Search notes" });
    fireEvent.change(search, { target: { value: "hello world" } });
    expect(screen.getByRole("button", { name: "Open First note" })).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "fontSize" } });
    expect(screen.queryByRole("button", { name: "Open First note" })).toBeNull();
    expect(screen.getByText("No notes match your search.")).toBeInTheDocument();
  });

  it("preserves a draft started while post-login notes are loading", async () => {
    const fetchMock = global.fetch as jest.Mock;
    const pendingNotes = deferred<ReturnType<typeof response>>();
    fetchMock
      .mockResolvedValueOnce(response(401, { error: "Please log in." }))
      .mockResolvedValueOnce(response(200, { user: currentUser }))
      .mockImplementationOnce(() => pendingNotes.promise);

    render(<App />);
    fireEvent.change(await screen.findByLabelText("Email"), {
      target: { value: currentUser.email },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "correct-horse-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    await screen.findByText(currentUser.email);
    fireEvent.click(screen.getByRole("button", { name: "+ New note" }));
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Draft started during loading" },
    });

    await act(async () => {
      pendingNotes.resolve(response(200, []));
      await pendingNotes.promise;
    });

    expect(screen.getByLabelText("Title")).toHaveValue(
      "Draft started during loading",
    );
    expect(screen.getByRole("heading", { name: "New note" })).toBeInTheDocument();
  });

  it("clears the workspace when a protected notes request returns 401", async () => {
    const fetchMock = global.fetch as jest.Mock;
    fetchMock
      .mockResolvedValueOnce(response(200, { user: currentUser }))
      .mockResolvedValueOnce(response(401, { error: "Your session expired." }));

    render(<App />);

    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument();
    expect(screen.queryByText(currentUser.email)).toBeNull();
    expect(screen.queryByRole("region", { name: "Note editor" })).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("Your session expired.");
  });

  it("does not log out when the user cancels the unsaved-change prompt", async () => {
    const fetchMock = mockSignedIn();
    render(<App />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Open First note" }),
    );
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Unsaved title" },
    });
    jest.mocked(window.confirm).mockReturnValueOnce(false);

    fireEvent.click(screen.getByRole("button", { name: "Log out" }));

    expect(screen.getByLabelText("Title")).toHaveValue("Unsaved title");
    expect(screen.getByText(currentUser.email)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("keeps edits made during a save and updates the saved draft next time", async () => {
    const fetchMock = mockSignedIn([]);
    const pendingCreate = deferred<ReturnType<typeof response>>();
    fetchMock.mockImplementationOnce(() => pendingCreate.promise);
    render(<App />);

    const titleInput = await screen.findByLabelText("Title");
    fireEvent.change(titleInput, { target: { value: "First draft title" } });
    fireEvent.click(screen.getByRole("button", { name: "Save note" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    fireEvent.change(titleInput, { target: { value: "Newer draft title" } });

    await act(async () => {
      pendingCreate.resolve(
        response(201, {
          ...firstNote,
          id: "saved-draft",
          title: "First draft title",
        }),
      );
      await pendingCreate.promise;
    });

    expect(screen.getByLabelText("Title")).toHaveValue("Newer draft title");
    fetchMock.mockResolvedValueOnce(
      response(200, {
        ...firstNote,
        id: "saved-draft",
        title: "Newer draft title",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    expect(fetchMock.mock.calls[3][0]).toBe("/api/notes/saved-draft");
    expect(fetchMock.mock.calls[3][1].method).toBe("PATCH");
  });

  it("does not close a newer editor when an earlier save completes", async () => {
    const secondNote = {
      ...firstNote,
      id: "note-2",
      title: "Second note",
      content: "Second note content",
    };
    const fetchMock = mockSignedIn([firstNote, secondNote]);
    const pendingUpdate = deferred<ReturnType<typeof response>>();
    fetchMock.mockImplementationOnce(() => pendingUpdate.promise);
    render(<App />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Open First note" }),
    );
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Updated first note" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));

    fireEvent.click(screen.getByRole("button", { name: "Open Second note" }));
    expect(screen.getByLabelText("Title")).toHaveValue("Second note");

    await act(async () => {
      pendingUpdate.resolve(
        response(200, { ...firstNote, title: "Updated first note" }),
      );
      await pendingUpdate.promise;
    });

    expect(screen.getByLabelText("Title")).toHaveValue("Second note");
    expect(screen.getByRole("heading", { name: "Edit note" })).toBeInTheDocument();
  });

  it("ignores a previous account's pending notes response after another user signs in", async () => {
    const accountB = { id: "user-2", email: "second@example.com" };
    const noteFromA = { ...firstNote, title: "Account A note" };
    const noteFromB = { ...firstNote, id: "note-2", title: "Account B note" };
    const pendingAccountANotes = deferred<ReturnType<typeof response>>();
    const fetchMock = global.fetch as jest.Mock;
    fetchMock
      .mockResolvedValueOnce(response(200, { user: currentUser }))
      .mockImplementationOnce(() => pendingAccountANotes.promise)
      .mockResolvedValueOnce(response(204))
      .mockResolvedValueOnce(response(200, { user: accountB }))
      .mockResolvedValueOnce(response(200, [noteFromB]));

    render(<App />);
    await screen.findByText(currentUser.email);
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));

    fireEvent.change(await screen.findByLabelText("Email"), {
      target: { value: accountB.email },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "correct-horse-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    expect(await screen.findByText("Account B note")).toBeInTheDocument();

    await act(async () => {
      pendingAccountANotes.resolve(response(200, [noteFromA]));
      await pendingAccountANotes.promise;
    });

    expect(screen.getByText("Account B note")).toBeInTheDocument();
    expect(screen.queryByText("Account A note")).toBeNull();
  });
});
