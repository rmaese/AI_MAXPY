const canvas = document.getElementById("sketchCanvas");
const ctx = canvas.getContext("2d");
const overlay = document.getElementById("overlay");
const permissionModal = document.getElementById("permissionModal");
const acceptAiBtn = document.getElementById("acceptAiBtn");
const declineAiBtn = document.getElementById("declineAiBtn");

const addNodeBtn = document.getElementById("addNodeBtn");
const moveBtn = document.getElementById("moveBtn");
const connectBtn = document.getElementById("connectBtn");
const deleteBtn = document.getElementById("deleteBtn");
const undoBtn = document.getElementById("undoBtn");
const clearBtn = document.getElementById("clearBtn");
const startBtn = document.getElementById("startBtn");
const saveBtn = document.getElementById("saveBtn");
const conditionEl = document.getElementById("condition");
const promptEl = document.getElementById("prompt");
const nodeTypeEl = document.getElementById("nodeType");

const phasePill = document.getElementById("phasePill");
const conditionPill = document.getElementById("conditionPill");

const NODE_LIBRARY = {
  microphone: { label: "Mic", color: "#38bdf8", radius: 28 },
  sampler: { label: "Sampler", color: "#c084fc", radius: 30 },
  synth: { label: "Synth", color: "#f59e0b", radius: 32 },
  drum_machine: { label: "Drum", color: "#e879f9", radius: 30 },
  mixer: { label: "Mixer", color: "#22c55e", radius: 30 },
  fx: { label: "FX", color: "#f97316", radius: 28 },
  speaker: { label: "Speaker", color: "#ef4444", radius: 30 },
  recorder: { label: "Recorder", color: "#14b8a6", radius: 28 },
};

const metricsEls = {
  preNodeCount: document.getElementById("preNodeCount"),
  aiNodeCount: document.getElementById("aiNodeCount"),
  postNodeCount: document.getElementById("postNodeCount"),
  aiEdgeCount: document.getElementById("aiEdgeCount"),
  aiEditRatio: document.getElementById("aiEditRatio"),
  aiKeepRatio: document.getElementById("aiKeepRatio"),
  undosAfterAI: document.getElementById("undosAfterAI"),
  timeToEdit: document.getElementById("timeToEdit"),
  promptValue: document.getElementById("promptValue"),
};

let state = {};

function resetState() {
  state = {
    sessionId: crypto.randomUUID(),
    prompt: promptEl.value,
    condition: conditionEl.value,
    selectedNodeType: nodeTypeEl.value,
    phase: "pre_ai",
    tool: "add",
    nodes: [],
    edges: [],
    history: [],
    draggingNodeId: null,
    connectFromNodeId: null,
    pointer: null,
    aiTriggered: false,
    aiStartedAt: null,
    firstEditAfterAIAt: null,
    undosAfterAI: 0,
  };
  hidePermissionModal();
  overlay.classList.add("hidden");
  overlay.textContent = "";
  updatePills();
  redraw();
  updateMetrics();
}
resetState();

function updatePills() {
  conditionPill.textContent = `Condition: ${state.condition === "auto" ? "No-permission takeover" : "Permission-based takeover"}`;
  const phaseMap = { pre_ai: "user routing", ai: "AI routing", post_ai: "revision" };
  phasePill.textContent = `Phase: ${phaseMap[state.phase]}`;
  metricsEls.promptValue.textContent = state.prompt;
}

function canvasPoint(evt) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (evt.clientX - rect.left) * (canvas.width / rect.width),
    y: (evt.clientY - rect.top) * (canvas.height / rect.height),
  };
}

function setTool(tool) {
  state.tool = tool;
  addNodeBtn.classList.toggle("active", tool === "add");
  moveBtn.classList.toggle("active", tool === "move");
  connectBtn.classList.toggle("active", tool === "connect");
  deleteBtn.classList.toggle("active", tool === "delete");
}

addNodeBtn.addEventListener("click", () => setTool("add"));
moveBtn.addEventListener("click", () => setTool("move"));
connectBtn.addEventListener("click", () => setTool("connect"));
deleteBtn.addEventListener("click", () => setTool("delete"));
startBtn.addEventListener("click", resetState);
clearBtn.addEventListener("click", () => {
  state.nodes = [];
  state.edges = [];
  state.history = [];
  state.draggingNodeId = null;
  state.connectFromNodeId = null;
  state.pointer = null;
  redraw();
  updateMetrics();
});


conditionEl.addEventListener("change", () => {
  state.condition = conditionEl.value;
  updatePills();
});

promptEl.addEventListener("change", () => {
  state.prompt = promptEl.value;
  updatePills();
});

nodeTypeEl.addEventListener("change", () => {
  state.selectedNodeType = nodeTypeEl.value;
});

undoBtn.addEventListener("click", () => {
  if (!state.history.length) return;
  const action = state.history.pop();

  if (action.type === "addNode") {
    const node = state.nodes.find(n => n.id === action.nodeId);
    if (node) node.deleted = true;
  } else if (action.type === "deleteNode") {
    const node = state.nodes.find(n => n.id === action.nodeId);
    if (node) node.deleted = false;
  } else if (action.type === "moveNode") {
    const node = state.nodes.find(n => n.id === action.nodeId);
    if (node) {
      node.x = action.prevX;
      node.y = action.prevY;
      if (state.phase === "post_ai") markAiTouchedIfNearby(node.x, node.y);
    }
  } else if (action.type === "addEdge") {
    const edge = state.edges.find(e => e.id === action.edgeId);
    if (edge) edge.deleted = true;
  } else if (action.type === "deleteEdge") {
    const edge = state.edges.find(e => e.id === action.edgeId);
    if (edge) edge.deleted = false;
  }

  if (state.phase === "post_ai") state.undosAfterAI += 1;
  redraw();
  updateMetrics();
});

function activeNodes() {
  return state.nodes.filter(n => !n.deleted);
}

function activeEdges() {
  return state.edges.filter(e => !e.deleted);
}

function addNode(x, y, nodeType = null, author = null) {
  const typeKey = nodeType || state.selectedNodeType || "microphone";
  const preset = NODE_LIBRARY[typeKey] || {
    label: "Source",
    color: "#94a3b8",
    radius: 28,
  };

  const nodeAuthor =
    author || (state.phase === "pre_ai" ? "user_pre_ai" : "user_post_ai");

  const node = {
    id: crypto.randomUUID(),
    author: nodeAuthor,
    type: typeKey,
    label: preset.label,
    color: preset.color,
    x,
    y,
    radius: preset.radius,
    deleted: false,
    touchedAfterAI: false,
  };

  state.nodes.push(node);
  state.history.push({ type: "addNode", nodeId: node.id });

  if (state.phase === "post_ai") notePostAiEdit();

  redraw();
  updateMetrics();
  maybeTriggerAI();
}

addNodeBtn.addEventListener("click", () => {
  setTool("add");

  addNode(
    canvas.width / 2 + (Math.random() - 0.5) * 80,
    canvas.height / 2 + (Math.random() - 0.5) * 80,
    nodeTypeEl.value
  );
});
  


function addEdge(fromId, toId, author = null) {
  if (fromId === toId) return;
  const exists = state.edges.some(e => !e.deleted && e.from === fromId && e.to === toId);
  if (exists) return;
  const edge = {
    id: crypto.randomUUID(),
    author: author || (state.phase === "pre_ai" ? "user_pre_ai" : "user_post_ai"),
    from: fromId,
    to: toId,
    deleted: false,
    touchedAfterAI: false,
  };
  state.edges.push(edge);
  state.history.push({ type: "addEdge", edgeId: edge.id });
  if (state.phase === "post_ai") notePostAiEdit();
  redraw();
  updateMetrics();
  maybeTriggerAI();
}

function getNodeById(id) {
  return state.nodes.find(n => n.id === id && !n.deleted);
}

function getNodeAtPoint(x, y) {
  const nodes = [...activeNodes()].reverse();
  for (const node of nodes) {
    const dx = x - node.x;
    const dy = y - node.y;
    if (Math.hypot(dx, dy) <= node.radius) return node;
  }
  return null;
}

function pointToSegmentDistance(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (dx === 0 && dy === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return Math.hypot(px - projX, py - projY);
}

function getEdgeAtPoint(x, y) {
  const edges = [...activeEdges()].reverse();
  for (const edge of edges) {
    const from = getNodeById(edge.from);
    const to = getNodeById(edge.to);
    if (!from || !to) continue;
    const dist = pointToSegmentDistance(x, y, from.x, from.y, to.x, to.y);
    if (dist < 10) return edge;
  }
  return null;
}

function markAiTouchedIfNearby(x, y) {
  const aiNode = state.nodes.find(n => n.author === "ai" && !n.deleted && Math.hypot(n.x - x, n.y - y) < n.radius + 24);
  if (aiNode) aiNode.touchedAfterAI = true;
  const aiEdge = state.edges.find(e => {
    if (e.author !== "ai" || e.deleted) return false;
    const from = getNodeById(e.from);
    const to = getNodeById(e.to);
    if (!from || !to) return false;
    return pointToSegmentDistance(x, y, from.x, from.y, to.x, to.y) < 18;
  });
  if (aiEdge) aiEdge.touchedAfterAI = true;
}

function deleteNode(nodeId) {
  const node = state.nodes.find(n => n.id === nodeId);
  if (!node || node.deleted) return;
  node.deleted = true;
  state.history.push({ type: "deleteNode", nodeId });
  for (const edge of state.edges) {
    if (!edge.deleted && (edge.from === nodeId || edge.to === nodeId)) {
      edge.deleted = true;
      state.history.push({ type: "deleteEdge", edgeId: edge.id });
    }
  }
  if (state.phase === "post_ai") notePostAiEdit();
  redraw();
  updateMetrics();
}

function deleteEdge(edgeId) {
  const edge = state.edges.find(e => e.id === edgeId);
  if (!edge || edge.deleted) return;
  edge.deleted = true;
  state.history.push({ type: "deleteEdge", edgeId });
  if (state.phase === "post_ai") notePostAiEdit();
  redraw();
  updateMetrics();
}

function notePostAiEdit() {
  if (state.phase !== "post_ai") return;
  if (!state.firstEditAfterAIAt && state.aiStartedAt) {
    state.firstEditAfterAIAt = Date.now();
  }
}

function maybeTriggerAI() {
  if (state.aiTriggered || state.phase !== "pre_ai") return;
  const enoughNodes = activeNodes().length >= 2;
  const enoughEdges = activeEdges().length >= 1;
  if (!(enoughNodes || enoughEdges)) return;

  state.aiTriggered = true;
  if (state.condition === "auto") {
    triggerAICompletion();
  } else {
    showPermissionModal();
  }
}

function showPermissionModal() {
  permissionModal.classList.remove("hidden");
}

function hidePermissionModal() {
  permissionModal.classList.add("hidden");
}

acceptAiBtn.addEventListener("click", () => {
  hidePermissionModal();
  triggerAICompletion();
});

declineAiBtn.addEventListener("click", () => {
  hidePermissionModal();
  state.aiTriggered = false;
});

async function triggerAICompletion() {
  state.phase = "ai";
  state.aiStartedAt = Date.now();
  updatePills();
  overlay.textContent = "AI is routing...";
  overlay.classList.remove("hidden");

  const payload = {
    session_id: state.sessionId,
    prompt: state.prompt,
    condition: state.condition,
    nodes: state.nodes,
    edges: state.edges,
    seed: Date.now(),
  };

  try {
    const res = await fetch("/api/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    for (const node of data.ai_nodes || []) {
      state.nodes.push({ ...node, touchedAfterAI: false });
    }
    for (const edge of data.ai_edges || []) {
      state.edges.push({ ...edge, touchedAfterAI: false });
    }
  } catch (err) {
    console.error("AI completion failed", err);
    alert("AI completion failed. Check the server console.");
  } finally {
    state.phase = "post_ai";
    overlay.classList.add("hidden");
    updatePills();
    redraw();
    updateMetrics();
  }
}

function drawArrowhead(fromX, fromY, toX, toY, color) {
  const angle = Math.atan2(toY - fromY, toX - fromX);
  const size = 10;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(toX, toY);
  ctx.lineTo(toX - size * Math.cos(angle - Math.PI / 6), toY - size * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(toX - size * Math.cos(angle + Math.PI / 6), toY - size * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
}

function drawEdge(edge) {
  const from = getNodeById(edge.from);
  const to = getNodeById(edge.to);
  if (!from || !to) return;

  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy) || 1;
  const startX = from.x + (dx / dist) * (from.radius + 4);
  const startY = from.y + (dy / dist) * (from.radius + 4);
  const endX = to.x - (dx / dist) * (to.radius + 8);
  const endY = to.y - (dy / dist) * (to.radius + 8);

  ctx.strokeStyle = edge.author === "ai" ? "#7c3aed" : "#334155";
  ctx.lineWidth = edge.author === "ai" ? 4 : 3;
  if (edge.touchedAfterAI) ctx.setLineDash([10, 6]);
  ctx.beginPath();
  ctx.moveTo(startX, startY);
  ctx.lineTo(endX, endY);
  ctx.stroke();
  ctx.setLineDash([]);
  drawArrowhead(startX, startY, endX, endY, edge.author === "ai" ? "#7c3aed" : "#334155");
}

function drawNode(node) {
  ctx.fillStyle = node.color;
  ctx.beginPath();
  ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineWidth = node.author === "ai" ? 4 : 2;
  ctx.strokeStyle = node.touchedAfterAI ? "#111827" : "#ffffff";
  ctx.stroke();

  ctx.fillStyle = "#0f172a";
  ctx.font = "600 12px Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(node.label, node.x, node.y + 4);

  ctx.font = "500 10px Inter, sans-serif";
  ctx.fillStyle = "#0f172a";
  const authorLabel = node.author === "ai" ? "AI" : "YOU";
  ctx.fillText(authorLabel, node.x, node.y + node.radius + 16);
}

function redraw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  for (let x = 0; x < canvas.width; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }
  for (let y = 0; y < canvas.height; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }

  activeEdges().forEach(drawEdge);
  activeNodes().forEach(drawNode);

  if (state.tool === "connect" && state.connectFromNodeId && state.pointer) {
    const source = getNodeById(state.connectFromNodeId);
    if (source) {
      ctx.strokeStyle = "#7c3aed";
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(source.x, source.y);
      ctx.lineTo(state.pointer.x, state.pointer.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
}

function updateMetrics() {
  const preNodes = state.nodes.filter(n => !n.deleted && n.author === "user_pre_ai");
  const aiNodes = state.nodes.filter(n => n.author === "ai");
  const aiActiveNodes = aiNodes.filter(n => !n.deleted);
  const postNodes = state.nodes.filter(n => !n.deleted && n.author === "user_post_ai");
  const aiEdges = state.edges.filter(e => e.author === "ai");
  const aiActiveEdges = aiEdges.filter(e => !e.deleted);

  metricsEls.preNodeCount.textContent = String(preNodes.length);
  metricsEls.aiNodeCount.textContent = String(aiActiveNodes.length);
  metricsEls.postNodeCount.textContent = String(postNodes.length);
  metricsEls.aiEdgeCount.textContent = String(aiActiveEdges.length);

  const totalAiItems = aiNodes.length + aiEdges.length;
  const changedAiItems =
    aiNodes.filter(n => n.deleted || n.touchedAfterAI).length +
    aiEdges.filter(e => e.deleted || e.touchedAfterAI).length;

  const editRatio = totalAiItems ? Math.round((changedAiItems / totalAiItems) * 100) : 0;
  const keepRatio = totalAiItems ? 100 - editRatio : 0;

  metricsEls.aiEditRatio.textContent = `${editRatio}%`;
  metricsEls.aiKeepRatio.textContent = `${keepRatio}%`;
  metricsEls.undosAfterAI.textContent = String(state.undosAfterAI);

  if (state.firstEditAfterAIAt && state.aiStartedAt) {
    metricsEls.timeToEdit.textContent = `${((state.firstEditAfterAIAt - state.aiStartedAt) / 1000).toFixed(1)}s`;
  } else {
    metricsEls.timeToEdit.textContent = "—";
  }
}

canvas.addEventListener("mousedown", evt => {
  if (state.phase === "ai") return;
  const pt = canvasPoint(evt);
  state.pointer = pt;

  if (state.tool === "add") {
  addNode(pt.x, pt.y, nodeTypeEl.value);
  return;
}

  const hitNode = getNodeAtPoint(pt.x, pt.y);
  const hitEdge = getEdgeAtPoint(pt.x, pt.y);

  if (state.tool === "move") {
    if (hitNode) {
      state.draggingNodeId = hitNode.id;
      state.dragStart = { x: hitNode.x, y: hitNode.y };
    }
    return;
  }

  if (state.tool === "connect") {
    if (hitNode) {
      state.connectFromNodeId = hitNode.id;
      redraw();
    }
    return;
  }

  if (state.tool === "delete") {
    if (hitNode) {
      deleteNode(hitNode.id);
    } else if (hitEdge) {
      deleteEdge(hitEdge.id);
    }
  }
});

canvas.addEventListener("mousemove", evt => {
  if (state.phase === "ai") return;
  const pt = canvasPoint(evt);
  state.pointer = pt;

  if (state.tool === "move" && state.draggingNodeId) {
    const node = getNodeById(state.draggingNodeId);
    if (!node) return;
    node.x = Math.max(node.radius, Math.min(canvas.width - node.radius, pt.x));
    node.y = Math.max(node.radius, Math.min(canvas.height - node.radius, pt.y));
    if (state.phase === "post_ai") notePostAiEdit();
    redraw();
    updateMetrics();
    return;
  }

  if (state.tool === "connect" && state.connectFromNodeId) {
    redraw();
  }
});

canvas.addEventListener("mouseup", evt => {
  if (state.phase === "ai") return;
  const pt = canvasPoint(evt);

  if (state.tool === "move" && state.draggingNodeId) {
    const node = getNodeById(state.draggingNodeId);
    if (node && state.dragStart && (node.x !== state.dragStart.x || node.y !== state.dragStart.y)) {
      state.history.push({
        type: "moveNode",
        nodeId: node.id,
        prevX: state.dragStart.x,
        prevY: state.dragStart.y,
      });
      if (state.phase === "post_ai") markAiTouchedIfNearby(node.x, node.y);
      maybeTriggerAI();
    }
    state.draggingNodeId = null;
    state.dragStart = null;
    redraw();
    updateMetrics();
    return;
  }

  if (state.tool === "connect" && state.connectFromNodeId) {
    const sourceId = state.connectFromNodeId;
    const targetNode = getNodeAtPoint(pt.x, pt.y);
    if (targetNode && targetNode.id !== sourceId) {
      addEdge(sourceId, targetNode.id);
      if (state.phase === "post_ai") {
        markAiTouchedIfNearby(pt.x, pt.y);
      }
    }
    state.connectFromNodeId = null;
    redraw();
  }
});

canvas.addEventListener("mouseleave", () => {
  state.draggingNodeId = null;
  state.connectFromNodeId = null;
  state.pointer = null;
  redraw();
});

saveBtn.addEventListener("click", async () => {
  const surveyValues = Object.fromEntries(new FormData(document.getElementById("surveyForm")).entries());
  const payload = {
    session_id: state.sessionId,
    prompt: state.prompt,
    condition: state.condition,
    phase: state.phase,
    nodes: state.nodes,
    edges: state.edges,
    metrics: {
      ai_edit_ratio: metricsEls.aiEditRatio.textContent,
      ai_keep_ratio: metricsEls.aiKeepRatio.textContent,
      undos_after_ai: state.undosAfterAI,
      time_to_first_edit: metricsEls.timeToEdit.textContent,
    },
    survey: surveyValues,
    saved_at: new Date().toISOString(),
  };

  try {
    const res = await fetch("/api/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    alert(`Saved session to sessions/${data.path}`);
  } catch (err) {
    console.error("Save failed", err);
    alert("Save failed. Check the server console.");
  }
});

redraw();
updateMetrics();
