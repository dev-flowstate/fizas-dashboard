import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Landscape, Logo } from "../components/brand";
import { Button, Field, Input } from "../components/ui";
import { api } from "../lib/api";
import { deriveKey } from "../lib/password";

export function SignIn({ needsSetup }: { needsSetup: boolean }) {
  const client = useQueryClient();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    if (needsSetup && data.password !== data.confirm) return setError("The two passwords don't match.");
    setBusy(true);
    setError("");
    try {
      const key = await deriveKey(data.email, data.password);
      await api(needsSetup ? "/auth/setup" : "/auth/login", { method: "POST", json: { email: data.email, key, name: data.name, code: data.code } });
      await client.invalidateQueries();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(420px,1fr)_1.15fr]">
      <div className="flex flex-col px-6 py-8 sm:px-12 sm:py-10">
        <Logo />
        <form onSubmit={submit} className="enter m-auto w-full max-w-sm py-10">
          <h1 className="text-[34px] leading-tight">{needsSetup ? "Let's set up your dashboard" : "Good to see you"}</h1>
          <p className="mt-2 text-muted">{needsSetup ? "Create the owner account. This can only be done once, with the setup code you were given." : "Sign in to your orders, money and receipts."}</p>
          <div className="mt-7 space-y-4">
            {needsSetup && (
              <>
                <Field label="Setup code">{(p) => <Input {...p} name="code" required autoComplete="off" />}</Field>
                <Field label="Your name">{(p) => <Input {...p} name="name" required maxLength={100} autoComplete="name" />}</Field>
              </>
            )}
            <Field label="Email">{(p) => <Input {...p} name="email" type="email" required autoComplete="username" />}</Field>
            <Field label="Password" hint={needsSetup ? "At least 10 characters." : undefined}>
              {(p) => <Input {...p} name="password" type="password" required minLength={needsSetup ? 10 : undefined} autoComplete={needsSetup ? "new-password" : "current-password"} />}
            </Field>
            {needsSetup && <Field label="Password again">{(p) => <Input {...p} name="confirm" type="password" required autoComplete="new-password" />}</Field>}
          </div>
          {error && <p role="alert" className="mt-4 rounded-control bg-bad-tint px-3 py-2.5 text-[13px] text-bad">{error}</p>}
          <Button type="submit" busy={busy} className="mt-6 h-11 w-full">{needsSetup ? "Create owner account" : "Sign in"}</Button>
        </form>
      </div>
      <div className="relative hidden overflow-hidden bg-blue lg:block">
        <Landscape className="absolute inset-0 size-full" />
        <p className="absolute top-12 right-12 left-12 max-w-[13ch] font-display text-5xl leading-[1.05] font-medium text-paper">Every order, every rupee, in one place.</p>
      </div>
    </main>
  );
}
