
"use client";

import { type FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { staffLocationLoginPath } from "@/lib/data/staff-login";
import type { StaffFacility } from "@/lib/data/staff-facilities";
import { createClient } from "@/lib/supabase/client";

export function LoginForm({ location, nextPath }: {
  location?: { code: StaffFacility; label: string };
  nextPath: string;
}) {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (!email || !password) {
      setErrorMessage("Enter your email and password.");
      return;
    }

    try {
      setIsSigningIn(true);
      setErrorMessage("");

      const supabase = createClient();

      const { error } =
        await supabase.auth.signInWithPassword({
          email,
          password,
        });

      if (error) {
        throw error;
      }

      if (location) {
        window.location.replace(staffLocationLoginPath(location.code));
        return;
      }
      router.replace(nextPath);
      router.refresh();
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to sign in.",
      );
    } finally {
      setIsSigningIn(false);
    }
  }

  return (
    <main className="pbk-operations flex min-h-screen items-center justify-center bg-pbk-background px-4 text-white">
      <div className="w-full max-w-md rounded-3xl border border-zinc-800 bg-zinc-900 p-8 shadow-2xl">
        <div className="mb-8">
          <h1 className="mt-3 text-3xl font-black">
            {location ? `${location.label} Staff Login` : "Staff Login"}
          </h1>

          <p className="mt-2 text-sm text-zinc-400">
            {location?.code === "poulsbo"
              ? "Sign in to the Poulsbo Operations Hub."
              : "Sign in to the PBK Northwest Operations Hub."}
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-5"
        >
          <div>
            <label
              htmlFor="email"
              className="mb-2 block text-sm font-bold text-zinc-300"
            >
              Email
            </label>

            <input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) =>
                setEmail(event.target.value)
              }
              className="h-12 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-4 text-white outline-none transition focus:border-blue-500"
              placeholder="staff@example.com"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-2 block text-sm font-bold text-zinc-300"
            >
              Password
            </label>

            <input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) =>
                setPassword(event.target.value)
              }
              className="h-12 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-4 text-white outline-none transition focus:border-blue-500"
              placeholder="••••••••"
            />
          </div>

          {errorMessage && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
              {errorMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={isSigningIn}
            className="h-12 w-full rounded-xl bg-pbk-gold px-5 font-black text-pbk-ink transition hover:bg-pbk-gold-hover disabled:cursor-not-allowed disabled:bg-zinc-700 disabled:text-pbk-muted"
          >
            {isSigningIn ? "Signing In..." : "Sign In"}
          </button>
        </form>

        <button
          type="button"
          onClick={() => router.push("/reset-password")}
          className="mt-3 h-12 w-full rounded-xl border border-zinc-600 bg-zinc-800 px-5 font-bold text-white transition hover:bg-zinc-700"
        >
          Reset Password
        </button>

        <p className="mt-6 text-center text-xs text-zinc-500">
          Authorized staff only
        </p>
        {location && (
          <a href={`https://pbknw.com/welcome/${location.code}`} className="mt-4 block text-center text-sm font-semibold text-pbk-blue-light hover:underline">
            Back to {location.label} access
          </a>
        )}
      </div>
    </main>
  );
}
