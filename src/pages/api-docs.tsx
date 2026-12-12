import Head from "next/head";
import { useEffect, useRef } from "react";

declare global {
  interface Window {
    Scalar?: {
      createApiReference: (el: HTMLElement, opts: { url: string }) => void;
    };
  }
}

export default function ApiDocsPage() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let mounted = true;
    const mountScalar = () => {
      if (mounted && containerRef.current && window.Scalar?.createApiReference) {
        containerRef.current.innerHTML = "";
        window.Scalar.createApiReference(containerRef.current, {
          url: "/api/openapi.json",
        });
      }
    };

    if (window.Scalar?.createApiReference) {
      mountScalar();
      return () => {
        mounted = false;
      };
    }

    const script = document.createElement("script");
    script.src = "/api/scalar.js";
    script.async = true;
    script.onload = mountScalar;
    document.body.appendChild(script);

    return () => {
      mounted = false;
    };
  }, []);

  return (
    <>
      <Head>
        <title>API Reference — rationd</title>
      </Head>
      <div ref={containerRef} className="min-h-screen bg-bg text-ink" />
    </>
  );
}
