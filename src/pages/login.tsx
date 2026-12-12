import type { GetServerSideProps } from "next";
import { fromNodeHeaders } from "better-auth/node";
import Head from "next/head";
import { useRouter } from "next/router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useSnackbar } from "notistack";
import { auth } from "@/lib/auth";
import { authClient } from "@/lib/auth-client";

interface LoginForm {
  email: string;
  password: string;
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
  return { props: {} };
}) satisfies GetServerSideProps;

export default function LoginPage() {
  const router = useRouter();
  const { enqueueSnackbar } = useSnackbar();
  const [isLoading, setIsLoading] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginForm>();

  const onSubmit = async (data: LoginForm) => {
    await authClient.signIn.email(
      {
        email: data.email.trim().toLowerCase(),
        password: data.password,
      },
      {
        onRequest: () => setIsLoading(true),
        onSuccess: () => {
          router.push("/");
        },
        onError: (ctx) => {
          enqueueSnackbar(ctx.error.message || "Invalid email or password", {
            variant: "error",
          });
          setIsLoading(false);
        },
        onResponse: () => setIsLoading(false),
      },
    );
  };

  return (
    <>
      <Head>
        <title>Sign in — rationd</title>
      </Head>
      <main className="min-h-safe flex flex-col items-center justify-center px-3 py-8">
        <div className="panel w-full max-w-sm p-6 space-y-5">
          <header className="space-y-1 border-b border-line-soft pb-3">
            <h1 className="text-base font-bold tracking-tight">rationd</h1>
            <p className="text-xs text-ink-dim">Sign in to your account</p>
          </header>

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
                autoComplete="current-password"
                {...register("password", { required: "Password is required" })}
                className="field w-full"
              />
              {errors.password && (
                <span className="text-xs text-over">{errors.password.message}</span>
              )}
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="btn btn-primary w-full py-2"
            >
              {isLoading ? "Signing in…" : "Sign in"}
            </button>
          </form>

          <div className="pt-2 border-t border-line-soft text-center text-xs text-ink-dim">
            Need an account?{" "}
            <button
              type="button"
              onClick={() => router.push("/register")}
              className="text-accent underline cursor-pointer"
            >
              Register
            </button>
          </div>
        </div>
      </main>
    </>
  );
}
