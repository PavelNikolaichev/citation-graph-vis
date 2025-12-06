'use client'

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

export default function Home() {
  const sliderRef = useRef<HTMLDivElement>(null);
  // Observable mounts an input into a container div, so this should be a div ref
  const searchRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const histoRef = useRef<HTMLDivElement>(null);

  const [stats, setStats] = useState({
    totalNodes: 0,
    totalEdges: 0,
    filteredNodes: 0,
    filteredEdges: 0,
  });
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  useEffect(() => {
    let runtime: any | undefined;
    async function run() {
      try {
        const { Runtime } = await import("@observablehq/runtime");

        // Dynamically import the notebook module that we copied into public/notebooks
        const nb = await import("../public/notebooks/index.js");
        const define = nb.default ?? nb;

        runtime = new Runtime();

        // Provide a small runtime.fileAttachments shim that wraps the loader
        // used by the generated notebook bundle. The notebook will call
        // `main.builtin("FileAttachment", runtime.fileAttachments(name => ...))`.
        // This shim creates an object with convenient helpers (json, text,
        // arrayBuffer), pointing to the `public/notebooks/files/*` URLs.
        if (!('fileAttachments' in runtime)) {
          (runtime as any).fileAttachments = (loader: (name: string) => any) => {
            return (name: string) => {
              const meta = loader(name);
              if (!meta) throw new Error(`FileAttachment not found: ${name}`);
              const url = typeof meta.url === 'string' ? meta.url : String(meta.url);
              return {
                toString() { return url; },
                get url() { return url; },
                async text() {
                  const resp = await fetch(url);
                  if (!resp.ok) throw new Error(await resp.text());
                  return await resp.text();
                },
                async json() { return JSON.parse(await this.text()); },
                async arrayBuffer() { const resp = await fetch(url); return await resp.arrayBuffer(); },
                mimeType: meta.mimeType
              };
            };
          };
        }

        // Mount the notebook into our container - this must run on the client
        // Utility for safely mounting a DOM value into container (clears old content)
        const mountInto = (container: HTMLElement | null, value: Node | (Node | null)[] | null | undefined) => {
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
          fulfilled(value: any, name: string) {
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
                setUpdatedAt(new Date());
              } else if (name === "graph") {
                const { nodes = [], links = [] } = value || {};
                setStats((s) => ({
                  ...s,
                  filteredNodes: nodes.length,
                  filteredEdges: links.length,
                }));
                setUpdatedAt(new Date());
              }
            } catch (err) {
              console.warn("Observer error for", name, err);
            }
          },
          rejected(error: any, name: string) {
            console.error("rejected", name, error);
          },
        });

        // Create module with a custom factory; this prevents the runtime from mounting
        // all outputs into a single container while letting us take specific ones.
        const main = runtime.module(define, factory);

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
        setLoading(false);
      } catch (e) {
        // If anything goes wrong while dynamically importing or mounting the
        // module, log it but keep the app from crashing client side.
        console.error("Failed to load Observable runtime/module:", e);
        setLoading(false);
      }
    }
    run();
    return () => runtime && runtime.dispose && runtime.dispose();
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 font-sans dark:bg-black p-6">
      <main className="w-full max-w-6xl bg-white dark:bg-zinc-900 shadow-md rounded-xl p-8">
        {/* Header */}
        <header className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div>
              <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">Citation Graph Visualizer</h1>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">Explore a citation network with filters, a timeline, and theme histograms</p>
            </div>
          </div>
        </header>

        {/* Main Grid */}
        <section className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Left: Controls and stats */}
          <aside className="md:col-span-1 space-y-4">
            <div className="p-4 rounded-lg bg-zinc-50 dark:bg-zinc-800 border border-zinc-100 dark:border-zinc-700">
              <h3 className="text-sm font-semibold text-zinc-700 dark:text-zinc-200">Controls</h3>
              <div className="mt-3">
                <div ref={sliderRef} />
                <div ref={searchRef} className="mt-3" />
              </div>
              <div className="mt-3 text-xs text-zinc-500 dark:text-zinc-400 bg-white/60 dark:bg-black/40 p-2 rounded">
                <strong className="text-zinc-700 dark:text-zinc-200">Navigation tips:</strong>
                <ul className="list-disc ml-5 mt-1">
                  <li><strong>Mouse wheel</strong>: zoom in/out</li>
                  <li><strong>Right-button drag</strong>: pan the canvas</li>
                  <li><strong>Left-button drag</strong>: drag and reposition a node</li>
                </ul>
              </div>
            </div>

            <div className="p-4 rounded-lg bg-zinc-50 dark:bg-zinc-800 border border-zinc-100 dark:border-zinc-700">
              <h3 className="text-sm font-semibold text-zinc-700 dark:text-zinc-200">Stats</h3>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-white dark:bg-zinc-900 p-3 shadow-sm">
                  <div className="text-xs text-zinc-500">Total nodes</div>
                  <div className="text-lg font-bold">{stats.totalNodes}</div>
                </div>
                <div className="rounded-lg bg-white dark:bg-zinc-900 p-3 shadow-sm">
                  <div className="text-xs text-zinc-500">Total edges</div>
                  <div className="text-lg font-bold">{stats.totalEdges}</div>
                </div>
                <div className="rounded-lg bg-white dark:bg-zinc-900 p-3 shadow-sm">
                  <div className="text-xs text-zinc-500">Filtered nodes</div>
                  <div className="text-lg font-bold">{stats.filteredNodes}</div>
                </div>
                <div className="rounded-lg bg-white dark:bg-zinc-900 p-3 shadow-sm">
                  <div className="text-xs text-zinc-500">Filtered edges</div>
                  <div className="text-lg font-bold">{stats.filteredEdges}</div>
                </div>
              </div>
              {updatedAt ? (
                <div className="mt-3 text-xs text-zinc-500">Last updated: {updatedAt.toLocaleString()}</div>
              ) : null}
            </div>

            <div className="p-4 rounded-lg bg-zinc-50 dark:bg-zinc-800 border border-zinc-100 dark:border-zinc-700">
              <h3 className="text-sm font-semibold text-zinc-700 dark:text-zinc-200">About this demo</h3>
              <div className="mt-3 text-sm text-zinc-600 dark:text-zinc-400 space-y-2">
                <p>The visualization loads a citation graph (nodes + edges) and presents:</p>
                <ul className="list-disc ml-4">
                  <li>Interactive timeline slider — filter nodes by years</li>
                  <li>Search input — select root node by title</li>
                  <li>Chart — main network visualization</li>
                  <li>Histogram — topical themes across the corpus, visualizes all the data</li>
                </ul>
              </div>
            </div>
          </aside>

          {/* Middle & right: Chart and histogram (span 2 columns on md+) */}
          <main className="md:col-span-2 space-y-4">
            <div className="rounded-lg bg-white dark:bg-zinc-900 p-4 border border-zinc-100 dark:border-zinc-700 shadow-sm min-h-[360px] flex flex-col">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-zinc-800 dark:text-zinc-50">Citation Network</h2>
                <div className="text-sm text-zinc-600 dark:text-zinc-400">Showing {stats.filteredNodes} / {stats.totalNodes} nodes</div>
              </div>
              <div className="flex-1 mt-3 overflow-hidden" aria-live="polite">
                {loading ? (
                  <div className="h-full w-full flex items-center justify-center text-sm text-zinc-500">Loading visualization…</div>
                ) : null}
                <div ref={chartRef} className="w-full h-full" />
              </div>
            </div>

            <div className="rounded-lg bg-white dark:bg-zinc-900 p-4 border border-zinc-100 dark:border-zinc-700 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-zinc-800 dark:text-zinc-50">Themes Histogram</h2>
                <div className="text-sm text-zinc-600 dark:text-zinc-400">A visual summary of document topics</div>
              </div>
              <div className="mt-3">
                <div ref={histoRef} />
                <div className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">Note: The histogram is static and represents the full corpus — it does not update when you filter or search.</div>
              </div>
            </div>
          </main>
        </section>
      </main>
    </div>
  );
}
