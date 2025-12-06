import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import Runtime from "@observablehq/runtime";
import define from "../public/notebooks/index.js";

export default function Home() {
  const sliderRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const histoRef = useRef<HTMLDivElement>(null);

  const [stats, setStats] = useState({
    totalNodes: 0,
    totalEdges: 0,
    filteredNodes: 0,
    filteredEdges: 0,
  });
  useEffect(() => {
    async function run() {
      // Mount the notebook into our container - this must run on the client
      // Utility for safely mounting a DOM value into container (clears old content)
      const mountInto = (container: HTMLDivElement | null, value: Node | Node[]) => {
        if (!container) return;
        if (value instanceof Node) {
          // Remove previous children and append the new DOM node
          while (container.firstChild)
            container.removeChild(container.firstChild);
          container.appendChild(value);
        } else if (Array.isArray(value)) {
          // If Observable returns an array of nodes
          while (container.firstChild)
            container.removeChild(container.firstChild);
          for (const v of value)
            if (v instanceof Node) container.appendChild(v);
        }
      };

      // Create an observer factory to mount only the pieces we need and update stats
      const factory = () => ({
        pending() { },
        fulfilled(value, name) {
          try {
            if (name === "viewof yearRange")
              mountInto(sliderRef.current, value);
            else if (name === "viewof searchTitle")
              mountInto(searchRef.current, value);
            else if (name === "chart") mountInto(chartRef.current, value);
            else if (name === "viewof themesHistomapCanvas")
              mountInto(histoRef.current, value);
            else if (name === "data") {
              // data is a JS object {nodes, edges}
              const { nodes = [], edges = [] } = value || {};
              setStats((s) => ({
                ...s,
                totalNodes: nodes.length,
                totalEdges: edges.length,
              }));
            } else if (name === "graph") {
              const { nodes = [], links = [] } = value || {};
              setStats((s) => ({
                ...s,
                filteredNodes: nodes.length,
                filteredEdges: links.length,
              }));
            }
          } catch (err) {
            console.warn("Observer error for", name, err);
          }
        },
        rejected(error, name) {
          console.error("rejected", name, error);
        },
      });

      // Create module with a custom factory; this prevents the runtime from mounting
      // all outputs into a single container while letting us take specific ones.
      const main = Runtime.module(define, factory);

      // Optional: read initial values to populate stats if they were already computed
      try {
        const data = await main.value("data");
        if (data)
          setStats((s) => ({
            ...s,
            totalNodes: (data.nodes || []).length,
            totalEdges: (data.edges || []).length,
          }));
        const graph = await main.value("graph");
        if (graph)
          setStats((s) => ({
            ...s,
            filteredNodes: (graph.nodes || []).length,
            filteredEdges: (graph.links || []).length,
          }));
      } catch (e) {
        // ignore
      }
    }
    run();
    return () => Runtime && Runtime.dispose && Runtime.dispose();
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 font-sans dark:bg-black">
      <main className="flex min-h-screen w-full max-w-3xl flex-col items-center justify-between py-32 px-16 bg-white dark:bg-black sm:items-start">
        <Image
          className="dark:invert"
          src="/next.svg"
          alt="Next.js logo"
          width={100}
          height={20}
          priority
        />
        <div className="flex flex-col items-center gap-6 text-center sm:items-start sm:text-left">
          <h1 className="max-w-xs text-3xl font-semibold leading-10 tracking-tight text-black dark:text-zinc-50">
            To get started, edit the page.tsx file.
          </h1>
          <p className="max-w-md text-lg leading-8 text-zinc-600 dark:text-zinc-400">
            Looking for a starting point or more instructions? Head over to{" "}
            <a
              href="https://vercel.com/templates?framework=next.js&utm_source=create-next-app&utm_medium=appdir-template-tw&utm_campaign=create-next-app"
              className="font-medium text-zinc-950 dark:text-zinc-50"
            >
              Templates
            </a>{" "}
            or the{" "}
            <a
              href="https://nextjs.org/learn?utm_source=create-next-app&utm_medium=appdir-template-tw&utm_campaign=create-next-app"
              className="font-medium text-zinc-950 dark:text-zinc-50"
            >
              Learning
            </a>{" "}
            center.
          </p>
        </div>
        <div className="flex flex-col gap-4 text-base font-medium sm:flex-row">
          <a
            className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-foreground px-5 text-background transition-colors hover:bg-[#383838] dark:hover:bg-[#ccc] md:w-[158px]"
            href="https://vercel.com/new?utm_source=create-next-app&utm_medium=appdir-template-tw&utm_campaign=create-next-app"
            target="_blank"
            rel="noopener noreferrer"
          >
            <Image
              className="dark:invert"
              src="/vercel.svg"
              alt="Vercel logomark"
              width={16}
              height={16}
            />
            Deploy Now
          </a>
          <a
            className="flex h-12 w-full items-center justify-center rounded-full border border-solid border-black/[.08] px-5 transition-colors hover:border-transparent hover:bg-black/[.04] dark:border-white/[.145] dark:hover:bg-[#1a1a1a] md:w-[158px]"
            href="https://nextjs.org/docs?utm_source=create-next-app&utm_medium=appdir-template-tw&utm_campaign=create-next-app"
            target="_blank"
            rel="noopener noreferrer"
          >
            Documentation
          </a>
        </div>
        {/* Graphs */}
        <div className="mt-20 w-full">
          <div ref={sliderRef} />
          <div ref={searchRef} className="mt-4" />
          <div className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">
            Stats: {stats.filteredNodes} / {stats.totalNodes} nodes,{" "}
            {stats.filteredEdges} / {stats.totalEdges} edges
          </div>
          <div ref={chartRef} className="mt-6" />
          <div ref={histoRef} className="mt-6" />
        </div>
      </main>
    </div>
  );
}
