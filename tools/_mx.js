// Mind Explorer — shared helpers. The manifest lists this file first in every tool's code.
// Only the tenant sandbox's generic CRUD bridge is used (listRecords / getRecord / createRecord / updateRecord), on
// LlmMemory, LlmMemoryReln, LlmMemoryType, LlmMemoryRelnType and LlmMind. Everything runs AS THE CALLER, under
// the same capability and per-row rules as PortableMind's own memory doors.
var MX = {
  CORE_TYPES: ['decision', 'fact', 'preference', 'learning', 'context'],
  SAMPLE: 400,       // rows read for counts / tags (the bridge returns no total_count)
  NODES: 48,         // most memories a graph draws
  SNIPPET: 280,      // characters of a memory's body sent for a node / card
  FULL: 4000         // characters of the body sent for the inspected memory
};

function mxText(value, max) {
  var s = value == null ? '' : String(value);
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function mxNum(value, fallback) {
  var n = parseFloat(value);
  return isFinite(n) ? n : fallback;
}

// Importance is a decimal(3,2) column the generic door does not range-check: keep it in 0..1 here.
function mxImportance(value, fallback) {
  var n = mxNum(value, fallback);
  return Math.round(Math.min(1, Math.max(0, n)) * 100) / 100;
}

function mxTags(value) {
  var list = Array.isArray(value) ? value : String(value || '').split(',');
  var seen = {}, out = [];
  list.forEach(function (tag) {
    var t = String(tag == null ? '' : tag).trim().toLowerCase().replace(/\s+/g, '-').slice(0, 40);
    if (t && !seen[t] && out.length < 12) { seen[t] = true; out.push(t); }
  });
  return out;
}

function mxId(value) {
  var n = parseInt(value, 10);
  return isFinite(n) && n > 0 ? n : null;
}

function mxError(e) { return String((e && e.message) || e || 'failed').replace(/^Invalid access, Security returned the following error message /, ''); }

// { id -> internal_identifier } for memory types and relationship types (both global + workspace rows).
function mxTypeMaps() {
  var types = {}, relns = {};
  listRecords('LlmMemoryType', { limit: 200 }).data.forEach(function (t) { types[t.id] = t.internal_identifier; });
  try {
    listRecords('LlmMemoryRelnType', { limit: 200 }).data.forEach(function (t) { relns[t.id] = t.internal_identifier; });
  } catch (e) { /* edges are then labelled "linked" */ }
  return { types: types, relns: relns };
}

function mxTypeId(maps, iid) {
  var key = String(iid || '').toLowerCase();
  var found = null;
  Object.keys(maps.types).forEach(function (id) { if (maps.types[id] === key) found = parseInt(id, 10); });
  return found;
}

function mxMinds() {
  try {
    return listRecords('LlmMind', { limit: 50, sort: 'name asc' }).data
      .filter(function (m) { return m.active !== false; })
      .map(function (m) { return { id: m.id, name: m.name, is_default: !!m.is_default, memory_count: m.memory_count || 0 }; });
  } catch (e) { return []; }
}

// One memory as the card draws it. A "workspace" row (no person, no agent, not private) can be curated only by
// PortableMind's memory tools/editor, not by this app's generic writes — the card says so instead of failing.
function mxShape(m, maps, bodyMax) {
  var cf = m.custom_fields || {};
  var via = cf.updated_via || cf.created_via || null;
  return {
    id: m.id,
    title: mxText(m.title, 300),
    description: m.description && String(m.description).indexOf('Stored via LLM tool: ') !== 0 ? mxText(m.description, 600) : null,
    content: mxText(cf.content, bodyMax || MX.SNIPPET),
    type: maps.types[m.llm_memory_type_id] || 'memory',
    importance: mxImportance(m.importance_score, 0.5),
    tags: mxTags(cf.tags || []),
    created_at: m.created_at,
    updated_at: m.updated_at,
    access_count: m.access_count || 0,
    private: !!m.private,
    origin: via === 'extraction' ? 'extracted' : (via ? 'saved' : 'unknown'),
    via: via,
    source: {
      conversation_id: m.llm_conversation_id || null,
      agent_id: m.llm_agent_id || null,
      entity: m.source_entity_type ? m.source_entity_type + ' #' + m.source_entity_id : null
    },
    workspace_row: !m.user_id && !m.llm_agent_id && !m.private,
    app_link: m.app_link || null
  };
}

// Relationships with BOTH ends among `ids` (outgoing rows of the set, kept when the target is in the set too).
function mxEdgesAmong(ids, maps) {
  if (!ids.length) return [];
  var inSet = {};
  ids.forEach(function (id) { inSet[id] = true; });
  var rows;
  try {
    rows = listRecords('LlmMemoryReln', { search_query: { where: { source_memory_id: ids } }, limit: 1000 }).data;
  } catch (e) { return []; }
  return rows.filter(function (r) { return inSet[r.target_memory_id] && r.source_memory_id !== r.target_memory_id; })
    .map(function (r) { return mxEdge(r, maps); });
}

function mxEdge(r, maps) {
  return { id: r.id, source: r.source_memory_id, target: r.target_memory_id,
           type: maps.relns[r.llm_memory_reln_type_id] || 'linked', strength: mxImportance(r.strength, 0.5) };
}

function mxCounts(rows) {
  var types = {}, tags = {};
  rows.forEach(function (m) {
    types[m.type] = (types[m.type] || 0) + 1;
    m.tags.forEach(function (t) { tags[t] = (tags[t] || 0) + 1; });
  });
  var topTags = Object.keys(tags).map(function (t) { return { tag: t, count: tags[t] }; })
    .sort(function (a, b) { return b.count - a.count || (a.tag < b.tag ? -1 : 1); }).slice(0, 16);
  return { types: types, top_tags: topTags };
}

// The memories a graph draws: the most important, then the newest, at most MX.NODES.
function mxPick(rows, max) {
  var byImportance = rows.slice().sort(function (a, b) { return b.importance - a.importance; });
  var chosen = {}, out = [];
  function take(m) { if (!chosen[m.id] && out.length < max) { chosen[m.id] = true; out.push(m); } }
  byImportance.slice(0, Math.ceil(max * 0.7)).forEach(take);
  rows.forEach(take); // rows arrive newest first
  return out;
}

function mxListOptions(filters, limit) {
  var options = { limit: limit };
  if (filters.memory_type) options.memory_type = filters.memory_type;
  if (filters.mind_id) options.llm_mind_id = filters.mind_id;
  if (filters.min_importance != null) options.importance_score_min = filters.min_importance;
  if (filters.query) options.query = filters.query;
  return options;
}

function mxFilters(p) {
  var f = {};
  if (p.query != null && String(p.query).trim()) f.query = String(p.query).trim().slice(0, 200);
  if (p.memory_type != null && String(p.memory_type).trim() && String(p.memory_type).toLowerCase() !== 'all') {
    f.memory_type = String(p.memory_type).trim().toLowerCase();
  }
  if (p.tag != null && String(p.tag).trim()) f.tag = mxTags([p.tag])[0] || null;
  if (p.min_importance != null && String(p.min_importance) !== '') f.min_importance = mxImportance(p.min_importance, 0);
  if (p.mind_id != null && String(p.mind_id) !== '') f.mind_id = String(p.mind_id).toLowerCase() === 'none' ? 'none' : mxId(p.mind_id);
  if (!f.mind_id) delete f.mind_id;
  return f;
}

function mxTypeLine(counts) {
  return Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; })
    .map(function (t) { return counts[t] + ' ' + t; }).join(', ');
}
