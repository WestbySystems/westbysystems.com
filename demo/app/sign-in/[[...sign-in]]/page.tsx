import { SignIn } from "@clerk/nextjs";

export default function Page() {
  return (
    <main className="signin">
      <div className="brand big">
        <span className="dot" /> Studio
      </div>
      <p className="muted">Sign in to start a video run.</p>
      <SignIn />
    </main>
  );
}
