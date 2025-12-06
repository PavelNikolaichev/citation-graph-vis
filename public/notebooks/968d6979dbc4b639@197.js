import define1 from "./b2bbebd2f186ed03@1846.js";

function _1(md) {
  return md`
# Citation Graph Vis
  `;
}

async function _edges(FileAttachment) {
  return await FileAttachment("edges@1.json").json();
}

async function _nodes(FileAttachment) {
  return (await FileAttachment("nodes@1.json").json()).filter(
    (d) => d.abstract && d.date !== "0000-00-00"
  );
}

function _data(nodes, edges) {
  const nodeMap = new Map(nodes.map((d) => [d.id, d]));

  // Calculate Degree (Number of incoming citations)
  nodes.forEach((n) => (n.degree = 0));

  // Count connections
  edges.forEach((link) => {
    const target = nodeMap.get(link.target);
    if (target) {
      target.degree += 1;
    }
  });

  return { nodes, edges };
}

function _neighbors(data) {
  const map = new Map();

  // Initialize arrays for all nodes
  data.nodes.forEach((n) => map.set(n.id, []));

  // Fill with connections
  data.edges.forEach((e) => {
    // Add target to source's neighbors
    if (map.has(e.source)) map.get(e.source).push(e.target);
    // Add source to target's neighbors (so we see incoming citations too)
    if (map.has(e.target)) map.get(e.target).push(e.source);
  });

  return map;
}

function _config(width, d3, data) {
  return {
    width: 680, // Observable's built-in reactive width
    height: 800,
    minYear: d3.min(data.nodes, (d) => d.year),
    maxYear: d3.max(data.nodes, (d) => d.year),
    maxDegree: d3.max(data.nodes, (d) => d.degree),
  };
}

function _colorScale(d3, config) {
  return d3
    .scaleSequential(d3.interpolateTurbo)
    .domain([config.minYear, config.maxYear]);
}

function _sizeScale(d3, config) {
  return d3.scaleSqrt().domain([0, config.maxDegree]).range([10, 20]);
}

function _yearRange(interval, config) {
  return interval([config.minYear, config.maxYear], {
    step: 1,
    value: [1992, 1998],
    label: "Publication Year Range",
  });
}

function _visibleNodes(yearRange, data) {
  const [min, max] = yearRange;

  return data.nodes.filter((d) => d.year >= min && d.year <= max);
}

function _searchTitle(Inputs, visibleNodes) {
  const input = Inputs.text({
    placeholder: "Type a paper title...",
    value:
      "Fluctuation Spectra of Tilted and Intersecting D-branes from the Born-Infeld Action",
    label: "Search Root Paper",
    datalist: visibleNodes.map((d) => d.title), // Updates automatically when slider moves!
    submit: true,
  });
  return input;
}

function _graph(searchTitle, visibleNodes, data) {
  const query = searchTitle;
  const validNodes = visibleNodes;
  const validIDs = new Set(validNodes.map((d) => d.id));

  let finalNodes = [];

  if (query && query.length > 0) {
    const rootNode = validNodes.find((d) => d.title === query);

    if (rootNode) {
      // 1. BUILD TWO MAPS (Forward & Reverse)
      // "Preceding" (Root -> cites -> Target)
      const precedingMap = new Map();
      // "Following" (Source -> cites -> Root)
      const followingMap = new Map();

      data.edges.forEach((edge) => {
        // D3 Safety: Handle object vs string ID
        const sID =
          typeof edge.source === "object" ? edge.source.id : edge.source;
        const tID =
          typeof edge.target === "object" ? edge.target.id : edge.target;

        // Preceding Map (Outgoing Edges)
        if (!precedingMap.has(sID)) precedingMap.set(sID, []);
        precedingMap.get(sID).push(tID);

        // Following Map (Incoming Edges)
        if (!followingMap.has(tID)) followingMap.set(tID, []);
        followingMap.get(tID).push(sID);
      });

      // 2. SPLIT-DIRECTION BFS
      const connectedIDs = new Set([rootNode.id]);

      // Queue Item: { id, direction, depth }
      // direction: 'root' (starts both), 'preceding' (only goes down), 'following' (only goes up)
      const queue = [{ id: rootNode.id, direction: "root", depth: 0 }];

      const PRECEDING_LIMIT = 2;

      while (queue.length > 0) {
        const { id: currentID, direction, depth } = queue.shift();

        // --- BRANCH 1: HANDLE PRECEDING (References) ---
        // Look for neighbors in `precedingMap` (Nodes we cite)
        // Allowed if we are at Root OR already traveling in 'preceding' direction
        if (direction === "root" || direction === "preceding") {
          // STOP logic: Only stop if we hit the depth limit
          if (depth < PRECEDING_LIMIT) {
            const targets = precedingMap.get(currentID) || [];
            for (const nextID of targets) {
              if (validIDs.has(nextID) && !connectedIDs.has(nextID)) {
                connectedIDs.add(nextID);
                // Enqueue as 'preceding' so it keeps following this rule
                queue.push({
                  id: nextID,
                  direction: "preceding",
                  depth: depth + 1,
                });
              }
            }
          }
        }

        // --- BRANCH 2: HANDLE FOLLOWING (Citations/The Rest) ---
        // Look for neighbors in `followingMap` (Nodes that cite us)
        // Allowed if we are at Root OR already traveling in 'following' direction
        if (direction === "root" || direction === "following") {
          // NO LIMIT logic here (Infinite depth)
          const sources = followingMap.get(currentID) || [];
          for (const nextID of sources) {
            if (validIDs.has(nextID) && !connectedIDs.has(nextID)) {
              connectedIDs.add(nextID);
              // Enqueue as 'following'
              queue.push({
                id: nextID,
                direction: "following",
                depth: depth + 1,
              });
            }
          }
        }
      }

      finalNodes = validNodes.filter((d) => connectedIDs.has(d.id));
    } else {
      finalNodes = [];
    }
  } else {
    // No Search active
    finalNodes = validNodes.map((d) => ({ ...d }));
  }

  // --- Final Edge Calculation ---
  const finalIDs = new Set(finalNodes.map((d) => d.id));
  const links = data.edges
    .filter((d) => {
      const sID = typeof d.source === "object" ? d.source.id : d.source;
      const tID = typeof d.target === "object" ? d.target.id : d.target;
      return finalIDs.has(sID) && finalIDs.has(tID);
    })
    .map((d) => ({ ...d }));

  return { nodes: finalNodes, links };
}

function _chart(
  config,
  yearRange,
  d3,
  graph,
  sizeScale,
  colorScale,
  searchTitle,
  invalidation
) {
  // 1. Setup Canvas
  const canvas = document.createElement("canvas");
  canvas.width = config.width;
  canvas.height = config.height;
  const context = canvas.getContext("2d");
  // Keep track of the d3 zoom transform
  let transform = d3.zoomIdentity;

  // --- CHANGE 1: TIME SCALE SETUP ---
  // Convert the numeric yearRange (e.g., [1990, 2000]) into full Date objects
  const minDate = new Date(yearRange[0], 0, 1); // Jan 1st of min year
  const maxDate = new Date(yearRange[1], 11, 31); // Dec 31st of max year

  // Use scaleTime for continuous mapping
  const yScale = d3
    .scaleTime()
    .domain([minDate, maxDate])
    .range([50, config.height - 50]);

  // 3. Setup Physics Simulation
  const simulation = d3
    .forceSimulation(graph.nodes)
    .force(
      "link",
      d3
        .forceLink(graph.links)
        .id((d) => d.id)
        .strength(0.1)
    )
    .force("charge", d3.forceManyBody().strength(-40))
    .force(
      "collide",
      d3.forceCollide((d) => sizeScale(d.degree) + 3)
    )
    // --- CHANGE 2: FORCE Y USING EXACT DATE ---
    // We parse d.date (string) into a Date object.
    // Fallback to d.year if d.date is missing.
    .force(
      "y",
      d3
        .forceY((d) => {
          const dateObj = d.date ? new Date(d.date) : new Date(d.year, 0, 1);
          return yScale(dateObj);
        })
        .strength(3)
    )
    .force("x", d3.forceX(config.width / 2).strength(0.08));

  // 4. The Render Loop
  function ticked() {
    context.clearRect(0, 0, config.width, config.height);
    context.save();

    // Apply zoom transform so everything is scaled/translated
    context.translate(transform.x, transform.y);
    context.scale(transform.k, transform.k);

    // --- CHANGE 3: DRAW BACKGROUND GRID (Using Time Ticks) ---
    // Adjust style values so they look consistent while zooming
    context.strokeStyle = "#333";
    context.fillStyle = "#555";
    // Keep font readable in screen pixels by dividing by transform.k
    const safeK = Math.max(0.1, transform.k);
    context.font = `${10 / safeK}px sans-serif`;
    context.lineWidth = 1 / safeK;
    context.beginPath();

    // Get ticks for every year (d3.timeYear)
    // This ensures we draw lines exactly at Jan 1st of each year
    const yearTicks = yScale.ticks(d3.timeYear);

    yearTicks.forEach((date) => {
      const yPos = yScale(date);

      // Draw line
      context.moveTo(0, yPos);
      context.lineTo(config.width, yPos);

      // Draw label (Extract year number from the date object)
      context.fillText(date.getFullYear(), 10, yPos - 2);
    });
    context.stroke();

    // --- Draw Links ---
    context.beginPath();
    graph.links.forEach((d) => {
      context.moveTo(d.source.x, d.source.y);
      context.lineTo(d.target.x, d.target.y);
    });
    context.strokeStyle = "#999";
    context.globalAlpha = 0.4;
    context.lineWidth = 1 / safeK;
    context.stroke();

    // --- Draw Nodes ---
    context.globalAlpha = 1;
    graph.nodes.forEach((d) => {
      context.beginPath();
      const r = sizeScale(d.degree);
      context.arc(d.x, d.y, r, 0, 2 * Math.PI);

      context.fillStyle = colorScale(d.year);
      context.fill();

      // Stroke / Highlight Logic
      if (searchTitle && d.title === searchTitle) {
        context.lineWidth = 4 / safeK; // scale to screen
        context.strokeStyle = "#ff00ff";
        context.stroke();
        // Glow effect
        context.shadowBlur = 10 / safeK;
        context.shadowColor = "#ff00ff";
        context.stroke();
        context.shadowBlur = 0;
      } else {
        context.lineWidth = 1.5 / safeK;
        context.strokeStyle = "#fff";
        context.stroke();
      }
    });

    context.restore();
  }

  simulation.on("tick", ticked);

  // 5. Tooltip Setup (HTML Overlay)
  const tooltip = d3
    .select("body")
    .append("div")
    .attr("class", "tooltip")
    .style("opacity", 0)
    .style("position", "absolute")
    .style("background", "rgba(20, 20, 20, 0.9)")
    .style("color", "#fff")
    .style("padding", "8px")
    .style("border", "1px solid #555")
    .style("border-radius", "4px")
    .style("pointer-events", "none")
    .style("font-family", "sans-serif")
    .style("font-size", "12px")
    .style("max-width", "250px")
    .style("z-index", "1000");

  // 6. Canvas Interaction Handlers
  // Add zoom and drag handlers
  const canvasSel = d3.select(canvas);

  const zoom = d3
    .zoom()
    // Allow wheel & touch gestures for zooming, plus right-button (button===2) pointerdown/mousedown for panning.
    // Ensure we check for pointerdown as newer browsers fire pointer events.
    .filter(
      (event) =>
        event.type === "wheel" ||
        event.type === "touchstart" ||
        ((event.type === "mousedown" || event.type === "pointerdown") &&
          event.button === 2)
    )
    .scaleExtent([0.3, 8])
    .on("zoom", (event) => {
      transform = event.transform;
      // Redraw with new transform (don't restart simulation)
      ticked();
    });

  canvasSel
    .call(zoom)
    // Prevent the browser context menu while using right-button panning
    .on("contextmenu", (event) => {
      if (event && event.preventDefault) event.preventDefault();
    })
    .call(
      d3
        .drag()
        .filter((event) => event.type === "touchstart" || event.button === 0) // Only left button should drag nodes (touch also)
        .subject((event) => {
          // Convert screen coords to world coords (inverse transform)
          const [sx, sy] = d3.pointer(event, canvas);
          const x = (sx - transform.x) / transform.k;
          const y = (sy - transform.y) / transform.k;
          let subject = null;
          let distance = 20 / Math.max(0.1, transform.k);
          for (const node of graph.nodes) {
            const d = Math.hypot(x - node.x, y - node.y);
            if (d < distance) {
              distance = d;
              subject = node;
            }
          }
          return subject;
        })
        .on("start", (event) => {
          if (!event.active) simulation.alphaTarget(0.3).restart();
          event.subject.fx = event.subject.x;
          event.subject.fy = event.subject.y;
        })
        .on("drag", (event) => {
          // Convert screen coords to world coords for fx/fy using the current pointer
          const [sx, sy] = d3.pointer(event, canvas);
          event.subject.fx = (sx - transform.x) / transform.k;
          event.subject.fy = (sy - transform.y) / transform.k;
        })
        .on("end", (event) => {
          if (!event.active) simulation.alphaTarget(0);
          event.subject.fx = null;
          event.subject.fy = null;
        })
    )
    // Visually switch cursor while panning with right-button (handle pointer events too)
    .on("pointerdown", (e) => {
      if (e && e.button === 2) canvas.style.cursor = "grabbing";
    })
    .on("pointerup", (e) => {
      if (e && e.button === 2) canvas.style.cursor = "default";
    })
    .on("pointerleave", (e) => {
      if (e && e.buttons & 2) canvas.style.cursor = "default";
    })
    .on("mousemove", (event) => {
      // If the right mouse button is pressed, we are panning: don't show tooltips
      if (event.buttons & 2) {
        tooltip.style("opacity", 0);
        canvas.style.cursor = "grabbing";
        return;
      }
      const [mx, my] = d3.pointer(event, canvas);
      const invX = (mx - transform.x) / transform.k;
      const invY = (my - transform.y) / transform.k;
      // (cursor handling already set on the selection)
      const subject = graph.nodes.find(
        (node) =>
          Math.hypot(invX - node.x, invY - node.y) <
          sizeScale(node.degree) + 5 / Math.max(0.1, transform.k)
      );

      if (subject) {
        tooltip.transition().duration(50).style("opacity", 1);
        tooltip
          .html(
            `
                <strong style="color:cyan">${subject.title}</strong><br/>
                <span style="color:#aaa">${subject.date}</span> • Citations: ${
              subject.degree
            }<br/>
                <br/>
                <em style="font-size:10px">${
                  subject.authors ? subject.authors.slice(0, 50) + "..." : ""
                }</em>
             `
          )
          .style("left", event.pageX + 15 + "px")
          .style("top", event.pageY - 15 + "px");

        canvas.style.cursor = "pointer";
      } else {
        tooltip.style("opacity", 0);
        canvas.style.cursor = "default";
      }
    });
  // Prevent built-in context menu and add pointer event handlers for cursor
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("pointerdown", (e) => {
    if (e && e.button === 2) canvas.style.cursor = "grabbing";
  });
  canvas.addEventListener("pointerup", (e) => {
    if (e && e.button === 2) canvas.style.cursor = "default";
  });
  canvas.addEventListener("pointerleave", (e) => {
    if (e && e.buttons & 2) canvas.style.cursor = "default";
  });

  invalidation.then(() => {
    simulation.stop();
    tooltip.remove();
  });

  return canvas;
}

function _drag(d3) {
  return (simulation) => {
    function dragstarted(event, d) {
      if (!event.active) simulation.alphaTarget(0.3).restart();
      d.fx = d.x;
      d.fy = d.y;
    }

    function dragged(event, d) {
      d.fx = event.x;
      d.fy = event.y;
    }

    function dragended(event, d) {
      if (!event.active) simulation.alphaTarget(0);
      d.fx = null;
      d.fy = null;
    }

    return d3
      .drag()
      .on("start", dragstarted)
      .on("drag", dragged)
      .on("end", dragended);
  };
}

function _allKeywords() {
  return [
    {
      cluster: "String Theory & Branes",
      keywords: [
        "brane",
        "branes",
        "closed",
        "compactification",
        "compactifications",
        "compactified",
        "dilaton",
        "dual",
        "duality",
        "heterotic",
        "heterotic string",
        "iia",
        "iib",
        "matrix model",
        "matrix theory",
        "membrane",
        "mirror",
        "open",
        "orbifold",
        "string",
        "string theory",
        "superstring",
        "target",
        "type iib",
      ],
    },
    {
      cluster: "QFT, Gauge Theory & High Energy Physics",
      keywords: [
        "abelian",
        "anomalous",
        "anomaly",
        "boson",
        "brst",
        "central charge",
        "chiral",
        "conformal",
        "conformal field",
        "dirac",
        "effective action",
        "fermion",
        "fermionic",
        "gauge",
        "gauge field",
        "gauge group",
        "gauge invariant",
        "gauge symmetry",
        "gauge theory",
        "gauged",
        "higgs",
        "infrared",
        "instanton",
        "instantons",
        "liouville",
        "loop",
        "monopole",
        "monopoles",
        "operator",
        "propagator",
        "qcd",
        "qed",
        "quark",
        "sigma",
        "sigma model",
        "standard model",
        "virasoro",
        "wilson",
      ],
    },
    {
      cluster: "Gravity, Cosmology & Black Holes",
      keywords: [
        "ad",
        "black",
        "black hole",
        "cosmological",
        "cosmological constant",
        "curvature",
        "curved",
        "extremal",
        "gravitational",
        "gravity",
        "hole",
        "horizon",
        "metric",
        "quantum gravity",
        "sitter",
        "spacetime",
        "universe",
      ],
    },
    {
      cluster: "Supersymmetry (SUSY)",
      keywords: [
        "bps",
        "super",
        "superconformal",
        "supergravity",
        "superspace",
        "supersymmetric",
        "supersymmetric gauge",
        "supersymmetric theory",
        "supersymmetry",
      ],
    },
    {
      cluster: "Mathematics, Geometry & Topology",
      keywords: [
        "affine",
        "algebra",
        "algebraic",
        "asymptotic",
        "boundary",
        "bundle",
        "central",
        "coefficient",
        "cohomology",
        "complex",
        "connection",
        "coordinate",
        "coset",
        "curve",
        "deformation",
        "derivative",
        "differential",
        "dimension",
        "dimensional",
        "discrete",
        "domain",
        "elliptic",
        "equation",
        "euclidean",
        "finite",
        "fixed point",
        "flat",
        "formula",
        "four dimension",
        "function",
        "functional",
        "generator",
        "geometric",
        "geometry",
        "global",
        "group",
        "harmonic",
        "identity",
        "infinite",
        "integrable",
        "integral",
        "lie",
        "lie algebra",
        "line",
        "linear",
        "manifold",
        "map",
        "matrix",
        "modular",
        "modulus",
        "modulus space",
        "noncommutative",
        "nonlinear",
        "plane",
        "point",
        "polynomial",
        "product",
        "quantum group",
        "real",
        "representation",
        "series",
        "set",
        "singular",
        "singularity",
        "space",
        "spectral",
        "sum",
        "surface",
        "tensor",
        "theorem",
        "topological",
        "torus",
        "transformation",
        "twisted",
        "two dimensional",
        "unitary",
        "variable",
        "vector",
      ],
    },
    {
      cluster: "General Physics & Dynamics",
      keywords: [
        "action",
        "amplitude",
        "background",
        "bosonic",
        "bound",
        "bound state",
        "boundary condition",
        "canonical",
        "chain",
        "charge",
        "charged",
        "classical",
        "configuration",
        "consistent",
        "constant",
        "constraint",
        "continuum",
        "correction",
        "correlation",
        "correlation function",
        "coupled",
        "coupling",
        "coupling constant",
        "covariant",
        "critical",
        "current",
        "degree freedom",
        "density",
        "dynamic",
        "dynamical",
        "effect",
        "effective",
        "electric",
        "energy",
        "entropy",
        "equation motion",
        "evolution",
        "excitation",
        "external",
        "field",
        "field theory",
        "fixed",
        "flux",
        "free",
        "freedom",
        "fundamental",
        "ground",
        "hamiltonian",
        "hierarchy",
        "induced",
        "interacting",
        "interaction",
        "invariance",
        "invariant",
        "lagrangian",
        "light",
        "local",
        "lorentz",
        "magnetic",
        "magnetic field",
        "mass",
        "massive",
        "massless",
        "matter",
        "mechanic",
        "mechanism",
        "mode",
        "model",
        "momentum",
        "motion",
        "non",
        "particle",
        "partition",
        "partition function",
        "path",
        "path integral",
        "phase",
        "phase transition",
        "physical",
        "potential",
        "quantization",
        "quantized",
        "quantum",
        "quantum field",
        "quantum mechanic",
        "relativistic",
        "scalar",
        "scalar field",
        "scale",
        "scaling",
        "scattering",
        "sector",
        "soliton",
        "spectrum",
        "spin",
        "state",
        "static",
        "strong",
        "symmetry",
        "symmetry breaking",
        "temperature",
        "time",
        "toda",
        "transition",
        "vacuum",
        "vertex",
        "vortex",
        "wall",
        "wave",
      ],
    },
    {
      cluster: "Methods & Formalisms",
      keywords: [
        "ansatz",
        "approximation",
        "calculation",
        "diagram",
        "expansion",
        "formalism",
        "formulation",
        "lattice",
        "method",
        "perturbation",
        "perturbation theory",
        "perturbative",
        "procedure",
        "regularization",
        "renormalization",
        "renormalization group",
        "scheme",
        "solution",
        "technique",
      ],
    },
  ];
}

function _processData(d3) {
  return function processData(data, keywords) {
    // 1. Identify all unique cluster names
    const clusterNames = keywords.map((k) => k.cluster);

    // 2. Helper to find cluster for a text
    function findCluster(text) {
      const t = text.toLowerCase();
      for (const group of keywords) {
        for (const word of group.keywords) {
          // Simple inclusion check (can be regex if needed)
          if (t.includes(word.toLowerCase())) return group.cluster;
        }
      }
      return "Other"; // Fallback
    }

    // 3. Bin data by Date (e.g., Monthly or Yearly)
    // We use a Map to aggregate counts per time slice
    const bins = d3.rollup(
      data,
      (v) => {
        const counts = {};
        clusterNames.forEach((c) => (counts[c] = 0));
        counts["Other"] = 0;

        v.forEach((d) => {
          const text = (d.title + " " + (d.abstract || "")).toLowerCase();
          const cluster = findCluster(text);
          counts[cluster]++;
        });
        return counts;
      },
      // Binning logic: Round to nearest Month (or Year)
      (d) => d3.timeMonth(new Date(d.date))
    );

    // 4. Convert Map to Array for d3.stack
    const timeline = Array.from(bins, ([date, counts]) => {
      return { date, ...counts };
    }).sort((a, b) => a.date - b.date);

    // 5. Generate the Stack
    const series = d3
      .stack()
      .keys([...clusterNames, "Other"])
      .offset(d3.stackOffsetExpand) // Normalized (Histomap style: 0 to 1 width)
      .order(d3.stackOrderNone)(timeline);

    return { series, timeline, clusterNames: [...clusterNames, "Other"] };
  };
}

function _themesHistomapCanvas(allKeywords, d3, nodes) {
  // --- 1. CONFIGURATION ---
  const config = {
    width: 680,
    height: 720,
    margin: { top: 70, right: 210, bottom: 30, left: 40 },
    smoothingWindow: 4, // Keeps the curves smooth
  };

  const canvas = document.createElement("canvas");
  canvas.width = config.width;
  canvas.height = config.height;
  const ctx = canvas.getContext("2d");

  // --- 2. DATA PREP & SMOOTHING ---
  function getCluster(node) {
    const text = (
      (node.title || "") +
      " " +
      (node.abstract || "") +
      " " +
      (node.keywords ? node.keywords.join(" ") : "")
    ).toLowerCase();
    for (const group of allKeywords) {
      const regex = new RegExp(`\\b(${group.keywords.join("|")})\\b`, "i");
      if (regex.test(text)) return group.cluster;
    }
    return "Unclassified";
  }

  // Initial Binning
  const rawBins = d3.rollup(
    nodes,
    (v) => v.length,
    (d) => d3.timeMonth(new Date(d.date)),
    (d) => getCluster(d)
  );

  const clusterNames = allKeywords.map((d) => d.cluster);

  let timelineRaw = Array.from(rawBins, ([date, counts]) => {
    const row = { date };
    clusterNames.forEach((c) => (row[c] = counts.get(c) || 0));
    return row;
  }).sort((a, b) => a.date - b.date);

  // Smoothing
  const timelineData = timelineRaw.map((d, i, arr) => {
    const start = Math.max(0, i - config.smoothingWindow);
    const end = Math.min(arr.length, i + config.smoothingWindow + 1);
    const slice = arr.slice(start, end);
    const smoothedRow = { date: d.date };
    clusterNames.forEach((key) => {
      smoothedRow[key] = d3.mean(slice, (s) => s[key]);
    });
    return smoothedRow;
  });

  const stack = d3
    .stack()
    .keys(clusterNames)
    .offset(d3.stackOffsetExpand)
    .order(d3.stackOrderNone);

  const series = stack(timelineData);

  // --- 3. KEYWORD STATS ---
  const keywordStats = new Map();
  nodes.forEach((node) => {
    if (!node.keywords) return;
    const date = new Date(node.date).getTime();
    const cluster = getCluster(node);

    node.keywords.forEach((kw) => {
      const word = kw.trim();
      if (!word) return;
      if (!keywordStats.has(word)) {
        keywordStats.set(word, {
          word: word,
          count: 0,
          minTime: date,
          maxTime: date,
          cluster: cluster,
        });
      }
      const stats = keywordStats.get(word);
      stats.count++;
      if (date < stats.minTime) stats.minTime = date;
      if (date > stats.maxTime) stats.maxTime = date;
    });
  });

  // Increased candidates slightly to ensure we fill gaps
  const candidates = Array.from(keywordStats.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 500);

  // --- 4. SCALES ---
  const yScale = d3
    .scaleTime()
    .domain(d3.extent(timelineData, (d) => d.date))
    .range([config.margin.top, config.height - config.margin.bottom]);

  const xScale = d3
    .scaleLinear()
    .domain([0, 1])
    .range([config.margin.left, config.width - config.margin.right]);

  // Vintage Palette
  const vintagePalette = [
    "#E76F51",
    "#F4A261",
    "#E9C46A",
    "#2A9D8F",
    "#264653",
    "#8AB17D",
    "#D62828",
  ];
  const colorScale = d3
    .scaleOrdinal()
    .domain(clusterNames)
    .range(vintagePalette);

  // Sizing: Allow smaller fonts to fit into tight streams
  const sizeScale = d3
    .scaleSqrt()
    .domain(d3.extent(candidates, (d) => d.count))
    .range([10, 36]);

  const area = d3
    .area()
    .y((d) => yScale(d.data.date))
    .x0((d) => xScale(d[0]))
    .x1((d) => xScale(d[1]))
    .curve(d3.curveBasis)
    .context(ctx);

  // --- 5. SMART PLACEMENT (MULTI-LANE & DENSITY) ---
  const placedWords = [];
  const bisect = d3.bisector((d) => d.date).left;

  // Helper: Find index in timelineData
  function getIndex(date) {
    const i = bisect(timelineData, date);
    return Math.min(Math.max(0, i), timelineData.length - 1);
  }

  function checkCollision(box1, box2) {
    const p = 2; // Small padding
    return (
      box1.x < box2.x + box2.width + p &&
      box1.x + box1.width + p > box2.x &&
      box1.y < box2.y + box2.height + p &&
      box1.y + box1.height + p > box2.y
    );
  }

  // Shuffle array (Fisher-Yates) to make placement look organic
  function shuffle(array) {
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
  }

  // Placement Loop
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  candidates.forEach((kw) => {
    let baseFontSize = Math.floor(sizeScale(kw.count));

    // Data Range
    const startIndex = getIndex(new Date(kw.minTime));
    const endIndex = getIndex(new Date(kw.maxTime));
    const layer = series.find((s) => s.key === kw.cluster);
    if (!layer) return;

    // We try 3 size variations: Normal, Compact (80%), Tiny (60%)
    const attempts = [
      { size: baseFontSize, scale: 1.0 },
      { size: Math.max(12, baseFontSize * 0.8), scale: 0.8 },
      { size: Math.max(9, baseFontSize * 0.6), scale: 0.6 },
    ];

    let placementsForWord = 0;
    const maxRepeats = 1; // Increased repeats for filling huge clusters
    const minVerticalDist = config.height / 6; // Relaxed vertical distance

    for (const attempt of attempts) {
      if (placementsForWord >= maxRepeats) break;

      ctx.font = `bold ${attempt.size}px "Helvetica Neue", Arial, sans-serif`;
      const textWidth = ctx.measureText(kw.word).width;

      // GENERATE SPOTS FOR THIS SIZE
      let potentialSpots = [];

      for (let i = startIndex; i <= endIndex; i++) {
        const d = layer[i];
        if (!d) continue;

        const w = xScale(d[1]) - xScale(d[0]);
        const date = timelineData[i].date;
        const y = yScale(date);
        const xStart = xScale(d[0]);

        // If it barely fits, add CENTER spot
        if (w > textWidth + 10) {
          potentialSpots.push({
            x: xStart + w / 2,
            y: y,
            width: w, // Stream width
            lane: "center",
          });
        }

        // If it fits TWICE, add LEFT and RIGHT lanes
        // We use a factor of 2.2 to ensure nice spacing
        if (w > textWidth * 2.2) {
          potentialSpots.push({
            x: xStart + w * 0.25, // Left Lane
            y: y,
            width: w,
            lane: "left",
          });
          potentialSpots.push({
            x: xStart + w * 0.75, // Right Lane
            y: y,
            width: w,
            lane: "right",
          });
        }

        // If it's MASSIVE (e.g. Red cluster), add extreme edges
        if (w > textWidth * 3.5) {
          potentialSpots.push({
            x: xStart + w * 0.15, // Far Left
            y: y,
            width: w,
            lane: "far-left",
          });
          potentialSpots.push({
            x: xStart + w * 0.85, // Far Right
            y: y,
            width: w,
            lane: "far-right",
          });
        }
      }

      // Sort: Prefer widest streams, but shuffle same-width spots to randomize lanes
      potentialSpots.sort((a, b) => b.width - a.width);

      // Try to place in spots
      for (const spot of potentialSpots) {
        if (placementsForWord >= maxRepeats) break;

        const box = {
          x: spot.x - textWidth / 2,
          y: spot.y - attempt.size / 2,
          width: textWidth,
          height: attempt.size,
        };

        // --- BOUNDS CHECK & SHIFTING ---
        // Ensure that text boxes never overflow the drawing area or margins.
        const pad = 6; // small padding from stream edges
        const minX = config.margin.left + pad;
        const maxX = config.width - config.margin.right - pad;
        const minY = config.margin.top + pad;
        const maxY = config.height - config.margin.bottom - pad;

        // If the word width exceeds the available width, try to shrink or skip
        if (box.width > maxX - minX) {
          // Too wide to fit comfortably, skip this spot
          continue;
        }

        // Clamp horizontally: adjust left edge so the box stays inside the available width.
        let clampedX = Math.max(minX, Math.min(box.x, maxX - box.width));
        // Clamp vertically: keep text inside top/bottom margins
        let centerY = spot.y;
        centerY = Math.max(
          minY + box.height / 2,
          Math.min(centerY, maxY - box.height / 2)
        );

        // If clamping moved the box a bit, update box coordinates for collision check.
        box.x = clampedX;
        box.y = centerY - box.height / 2;

        // 1. Collision Check
        let overlap = false;
        for (const existing of placedWords) {
          if (checkCollision(box, existing.box)) {
            overlap = true;
            break;
          }
        }
        if (overlap) continue;

        // 2. Self-Collision Check (Vertical & Horizontal proximity)
        let tooCloseToSelf = false;
        for (const existing of placedWords) {
          if (existing.word === kw.word) {
            const dy = Math.abs(existing.y - centerY);
            // If we are placing the same word again, make sure it's far away vertically
            if (dy < minVerticalDist) {
              tooCloseToSelf = true;
              break;
            }
          }
        }
        if (tooCloseToSelf) continue;

        // Place it (use the clamped center coordinates)
        const centerX = box.x + box.width / 2;
        const centerYFinal = box.y + box.height / 2;
        // Place the word with clamped coordinates and its box
        placedWords.push({
          ...kw,
          x: centerX,
          y: centerYFinal,
          fontSize: attempt.size,
          box,
        });
        placementsForWord++;
      }
    }
  });

  // --- 6. RENDER ---
  let hoverCluster = null;

  function render() {
    ctx.clearRect(0, 0, config.width, config.height);

    // Background
    ctx.fillStyle = "#FDFCF5";
    ctx.fillRect(0, 0, config.width, config.height);

    // Streams
    series.forEach((layer) => {
      const key = layer.key;
      ctx.save();
      ctx.beginPath();
      area(layer);

      ctx.fillStyle = colorScale(key);
      // Interaction: Grey out others
      if (hoverCluster && hoverCluster !== key) {
        ctx.fillStyle = "#e0e0e0";
        ctx.globalAlpha = 0.4;
      } else {
        ctx.globalAlpha = 0.95;
      }
      ctx.fill();

      // White borders for "Paper Cutout" look
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = "#FDFCF5";
      ctx.stroke();
      ctx.restore();
    });

    // Words
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    placedWords.forEach((w) => {
      const isDimmed = hoverCluster && hoverCluster !== w.cluster;

      if (isDimmed) {
        ctx.fillStyle = "rgba(0,0,0,0.05)";
      } else {
        ctx.font = `bold ${w.fontSize}px "Helvetica Neue", Arial, sans-serif`;

        // Vintage Typography Effect
        ctx.fillStyle = "#222";
        ctx.fillText(w.word, w.x, w.y);
      }
    });
    ctx.restore();

    // Borders & Ticks
    ctx.save();
    ctx.strokeStyle = "#333";
    ctx.lineWidth = 1;
    ctx.font = "12px sans-serif";
    ctx.fillStyle = "#444";
    ctx.textAlign = "right";

    const yearTicks = yScale.ticks(d3.timeYear.every(1));
    ctx.beginPath();
    yearTicks.forEach((date) => {
      const y = Math.floor(yScale(date)) + 0.5;
      // Grid line
      ctx.moveTo(config.margin.left, y);
      ctx.lineTo(config.width - config.margin.right, y);
      // Label
      ctx.fillText(date.getFullYear(), config.margin.left - 10, y + 4);
    });
    ctx.strokeStyle = "rgba(0,0,0,0.08)"; // Very faint grid
    ctx.stroke();

    // Heavy Box Border
    ctx.strokeStyle = "#222";
    ctx.lineWidth = 2;
    ctx.strokeRect(
      config.margin.left,
      config.margin.top,
      config.width - config.margin.left - config.margin.right,
      config.height - config.margin.top - config.margin.bottom
    );
    ctx.restore();

    // Title
    ctx.save();
    ctx.font = "bold 24px Georgia, serif";
    ctx.fillStyle = "#111";
    ctx.textAlign = "center";
    ctx.fillText("THE HISTOMAP OF RESEARCH THEMES", config.width / 2, 35);
    ctx.font = "italic 14px Georgia, serif";
    ctx.fillText(
      "Relative Power of Contemporary Keywords & Clusters",
      config.width / 2,
      55
    );
    ctx.restore();

    // Legend
    const legendX = config.width - config.margin.right + 20;
    let legendY = config.margin.top;
    ctx.font = "bold 11px sans-serif";
    ctx.textAlign = "left";

    clusterNames.forEach((name) => {
      ctx.fillStyle = colorScale(name);
      if (hoverCluster && hoverCluster !== name) ctx.fillStyle = "#ccc";
      ctx.fillRect(legendX, legendY, 12, 12);

      ctx.fillStyle = "#333";
      ctx.fillText(name.substring(0, 25), legendX + 18, legendY + 10);
      legendY += 24;
    });
  }

  // --- 7. INTERACTION ---
  const bisectDate = d3.bisector((d) => d.date).left;

  d3.select(canvas).on("mousemove", (event) => {
    const [mx, my] = d3.pointer(event);
    if (mx < config.margin.left || mx > config.width - config.margin.right) {
      if (hoverCluster) {
        hoverCluster = null;
        render();
      }
      return;
    }
    const invertDate = yScale.invert(my);
    const index = Math.min(
      timelineData.length - 1,
      Math.max(0, bisectDate(timelineData, invertDate))
    );
    const d = timelineData[index];

    let found = null;
    if (d) {
      const xNorm = xScale.invert(mx);
      for (const layer of series) {
        const p = layer[index];
        if (p && xNorm >= p[0] && xNorm <= p[1]) {
          found = layer.key;
          break;
        }
      }
    }
    if (found !== hoverCluster) {
      hoverCluster = found;
      render();
    }
  });

  d3.select(canvas).on("mouseleave", () => {
    hoverCluster = null;
    render();
  });

  render();
  return canvas;
}

export default function define(runtime, observer) {
  const main = runtime.module();
  function toString() {
    return this.url;
  }
  const fileAttachments = new Map([
    [
      "edges@1.json",
      {
        url: new URL(
          "./files/6a7db67e41ee34a94d89beca6644e48fcab500448cb67a55aa590fea8d15a79e9d3c116dbabee4d78d450629196d85e9e1339929ab11eb51869c7a9662ecee1a.json",
          import.meta.url
        ),
        mimeType: "application/json",
        toString,
      },
    ],
    [
      "nodes@1.json",
      {
        url: new URL(
          "./files/001b17a36fd5e7bd4021f6d41b614497389bf120d28703f09259692897c1005ce992a2bfbeb1f4660ece10764b022f744e49ddb3c781f2bfcf0735ec17529107.json",
          import.meta.url
        ),
        mimeType: "application/json",
        toString,
      },
    ],
  ]);
  main.builtin(
    "FileAttachment",
    runtime.fileAttachments((name) => fileAttachments.get(name))
  );
  main.variable(observer()).define(["md"], _1);
  main.variable(observer("edges")).define("edges", ["FileAttachment"], _edges);
  main.variable(observer("nodes")).define("nodes", ["FileAttachment"], _nodes);
  main.variable(observer("data")).define("data", ["nodes", "edges"], _data);
  main
    .variable(observer("neighbors"))
    .define("neighbors", ["data"], _neighbors);
  main
    .variable(observer("config"))
    .define("config", ["width", "d3", "data"], _config);
  main
    .variable(observer("colorScale"))
    .define("colorScale", ["d3", "config"], _colorScale);
  main
    .variable(observer("sizeScale"))
    .define("sizeScale", ["d3", "config"], _sizeScale);
  const child1 = runtime.module(define1);
  main.import("interval", child1);
  main
    .variable(observer("viewof yearRange"))
    .define("viewof yearRange", ["interval", "config"], _yearRange);
  main
    .variable(observer("yearRange"))
    .define("yearRange", ["Generators", "viewof yearRange"], (G, _) =>
      G.input(_)
    );
  main
    .variable(observer("visibleNodes"))
    .define("visibleNodes", ["yearRange", "data"], _visibleNodes);
  main
    .variable(observer("viewof searchTitle"))
    .define("viewof searchTitle", ["Inputs", "visibleNodes"], _searchTitle);
  main
    .variable(observer("searchTitle"))
    .define("searchTitle", ["Generators", "viewof searchTitle"], (G, _) =>
      G.input(_)
    );
  main
    .variable(observer("graph"))
    .define("graph", ["searchTitle", "visibleNodes", "data"], _graph);
  main
    .variable(observer("chart"))
    .define(
      "chart",
      [
        "config",
        "yearRange",
        "d3",
        "graph",
        "sizeScale",
        "colorScale",
        "searchTitle",
        "invalidation",
      ],
      _chart
    );
  main.variable(observer("drag")).define("drag", ["d3"], _drag);
  main.variable(observer("allKeywords")).define("allKeywords", _allKeywords);
  main
    .variable(observer("processData"))
    .define("processData", ["d3"], _processData);
  main
    .variable(observer("viewof themesHistomapCanvas"))
    .define(
      "viewof themesHistomapCanvas",
      ["allKeywords", "d3", "nodes"],
      _themesHistomapCanvas
    );
  main
    .variable(observer("themesHistomapCanvas"))
    .define(
      "themesHistomapCanvas",
      ["Generators", "viewof themesHistomapCanvas"],
      (G, _) => G.input(_)
    );
  return main;
}
