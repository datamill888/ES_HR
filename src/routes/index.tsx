import { useAuth, useUser } from "@incorta/auth/react";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Your App" },
      {
        name: "description",
        content: "Replace this with a one-sentence description of your app.",
      },
      { property: "og:title", content: "Your App" },
      {
        property: "og:description",
        content: "Replace this with a one-sentence description of your app.",
      },
    ],
  }),
  component: Index,
});

// Signed-in identity chip — the pattern for user-aware UI anywhere in the
// app: useUser() for the Incorta user (name/email/roles), useAuth() for
// signOut. signOut() lands on the ungated /auth/signed-out page — sending
// it to an app page instead would bounce through Incorta SSO and sign the
// user straight back in.
function UserChip() {
  const user = useUser();
  const { signOut } = useAuth();
  if (!user) return null;
  return (
    <div className="absolute top-4 right-4 flex items-center gap-3 rounded-full border border-input bg-background px-4 py-1.5 text-sm shadow-sm">
      <span className="text-secondary-foreground">
        Signed in as{" "}
        <span className="font-medium text-foreground">
          {user.name ?? user.sub}
        </span>
      </span>
      <button
        onClick={() => void signOut()}
        className="font-medium text-foreground underline-offset-4 transition-colors hover:underline"
      >
        Sign out
      </button>
    </div>
  );
}

// IMPORTANT: Replace this placeholder. See ./README.md for routing conventions.
function Index() {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-4 text-center">
      <UserChip />
      <h1 className="text-4xl font-bold tracking-tight text-foreground">
        Welcome
      </h1>
      <p className="max-w-md text-secondary-foreground">
        Edit{" "}
        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-sm">
          src/routes/index.tsx
        </code>{" "}
        to get started.
      </p>
    </div>
  );
}
