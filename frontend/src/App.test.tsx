import { render, screen } from "@testing-library/react";
import App from "./App";

describe("Notes app", () => {
  beforeEach(() => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        {
          id: "note-1",
          title: "First note",
          content: "A little reminder",
          createdAt: "2026-12-08T12:00:00.000Z",
          updatedAt: "2026-12-08T12:00:00.000Z",
        },
      ],
    }) as jest.Mock;
  });

  it("shows notes loaded from the API", async () => {
    render(<App />);

    expect(await screen.findByText("First note")).toBeInTheDocument();
    expect(screen.getByText("A little reminder")).toBeInTheDocument();
  });
});
