import type { GetServerSideProps } from "next";
import { fromNodeHeaders } from "better-auth/node";
import Head from "next/head";
import { useRouter } from "next/router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useSnackbar } from "notistack";
import { auth } from "@/lib/auth";
import { getRegistrationStatus } from "@/lib/get-user";

interface RegisterPageProps {
  open: boolean;
  inviteRequired: boolean;
}

interface RegisterForm {
  email: string;
  password: string;
  inviteCode?: string;
}

export const getServerSideProps = (async (context) => {
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(context.req.headers),
  });
  if (session) {
    return {
      redirect: {
        destination: "/",
        permanent: false,
      },
    };
  }
  const status = getRegistrationStatus();
  return {
    props: {
      open: status.open,
      inviteRequired: status.inviteRequired,
    },
  };
}) satisfies GetServerSideProps<RegisterPageProps>;

export default function RegisterPage({ open, inviteRequired }: RegisterPageProps) {
  const router = useRouter();
  const { enqueueSnackbar } = useSnackbar();
  const [isLoading, setIsLoading] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterForm>();

  const onSubmit = async (data: RegisterForm) => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: data.email.trim().toLowerCase(),
          password: data.password,
          inviteCode: data.inviteCode,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        enqueueSnackbar(json.error || "Registration failed", { variant: "error" });
        setIsLoading(false);
        return;
      }
      enqueueSnackbar("Account created", { variant: "success" });
      router.push("/");
    } catch {
      enqueueSnackbar("Network error during registration", { variant: "error" });
      setIsLoading(false);
    }
  };

  return (
    <>
      <Head>
        <title>Register — rationd</title>
      </Head>
      <main className="min-h-safe flex flex-col items-center justify-center px-3 py-8">
        <div className="panel w-full max-w-sm p-6 space-y-5">
          <header className="space-y-1 border-b border-line-soft pb-3">
            <h1 className="text-base font-bold tracking-tight">rationd</h1>
            <p className="text-xs text-ink-dim">Create an account</p>
          </header>

          {!open ? (
            <div className="panel bg-panel-2 p-3 text-xs text-ink-dim space-y-2">
              <p>Registration is closed on this server.</p>
              <p className="text-ink-faint">
                Set <code className="num">INVITE_CODE</code> on the server to allow new sign-ups.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
              <div>
                <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">
                  Email
                </label>
                <input
                  type="email"
                  autoComplete="email"
                  {...register("email", { required: "Email is required" })}
                  className="field w-full"
                  placeholder="you@example.com"
                />
                {errors.email && (
                  <span className="text-xs text-over">{errors.email.message}</span>
                )}
              </div>

              <div>
                <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">
                  Password
                </label>
                <input
                  type="password"
                  autoComplete="new-password"
                  {...register("password", {
                    required: "Password is required",
                    minLength: { value: 8, message: "Minimum 8 characters" },
                  })}
                  className="field w-full"
                />
                {errors.password && (
                  <span className="text-xs text-over">{errors.password.message}</span>
                )}
              </div>

              {inviteRequired && (
                <div>
                  <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">
                    Invite code
                  </label>
                  <input
                    type="text"
                    {...register("inviteCode", { required: "Invite code is required" })}
                    className="field w-full"
                  />
                  {errors.inviteCode && (
                    <span className="text-xs text-over">{errors.inviteCode.message}</span>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={isLoading}
                className="btn btn-primary w-full py-2"
              >
                {isLoading ? "Creating account…" : "Create account"}
              </button>
            </form>
          )}

          <div className="pt-2 border-t border-line-soft text-center text-xs text-ink-dim">
            Already have an account?{" "}
            <button
              type="button"
              onClick={() => router.push("/login")}
              className="text-accent underline cursor-pointer"
            >
              Sign in
            </button>
          </div>
        </div>
      </main>
    </>
  );
}
