import { useState, type FormEvent } from "react";
import { loginUser, registerUser } from "./api";
import type { AuthUser } from "./types";

type AuthFormProps = {
  onAuthenticated: (user: AuthUser) => void | Promise<void>;
};

export default function AuthForm({ onAuthenticated }: AuthFormProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const user =
        mode === "register"
          ? await registerUser(email, password)
          : await loginUser(email, password);
      await onAuthenticated(user);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not sign in. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  function changeMode() {
    setMode((currentMode) =>
      currentMode === "login" ? "register" : "login",
    );
    setError("");
  }

  return (
    <section className="auth-section" aria-labelledby="auth-title">
      <h2 id="auth-title">
        {mode === "register" ? "Create an account" : "Log in"}
      </h2>

      <form onSubmit={handleSubmit}>
        <label htmlFor="auth-email">Email</label>
        <input
          id="auth-email"
          type="email"
          autoComplete="email"
          maxLength={320}
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />

        <label htmlFor="auth-password">Password</label>
        <input
          id="auth-password"
          type="password"
          autoComplete={mode === "register" ? "new-password" : "current-password"}
          minLength={8}
          maxLength={72}
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />

        {error && (
          <p className="error-message" role="alert">
            {error}
          </p>
        )}

        <div className="form-actions">
          <button type="submit" disabled={submitting}>
            {submitting
              ? "Please wait..."
              : mode === "register"
                ? "Sign up"
                : "Log in"}
          </button>
          <button
            className="button-secondary"
            type="button"
            onClick={changeMode}
          >
            {mode === "register" ? "I already have an account" : "Create an account"}
          </button>
        </div>
      </form>
    </section>
  );
}
