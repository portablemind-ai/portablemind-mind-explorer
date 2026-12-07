// mind_explorer_overview: the workspace's memory at a glance — counts by type, top tags, Minds, and a graph of
// its most important and newest memories with the links between them. Takes no required input (a nav command).
var maps = mxTypeMaps();
var filters = mxFilters(params || {});
delete filters.query; delete filters.tag; delete filters.min_importance; delete filters.memory_type;
var sample = listRecords('LlmMemory', mxListOptions(filters, MX.SAMPLE)).data.map(function (m) { return mxShape(m, maps); });
var counts = mxCounts(sample);
var memories = mxPick(sample, MX.NODES);
var edges = mxEdgesAmong(memories.map(function (m) { return m.id; }), maps);
var minds = mxMinds();
var mind = filters.mind_id ? minds.filter(function (m) { return m.id === filters.mind_id; })[0] : null;
var scope = mind ? 'Mind "' + mind.name + '"' : 'the workspace';
return {
  mode: 'overview',
  title: mind ? mind.name : 'Workspace memory',
  filters: filters,
  sampled: sample.length,
  sample_capped: sample.length >= MX.SAMPLE,
  type_counts: counts.types,
  top_tags: counts.top_tags,
  minds: minds,
  memories: memories,
  edges: edges,
  summary: sample.length
    ? 'Memory overview for ' + scope + ': ' + (sample.length >= MX.SAMPLE ? 'the newest ' + sample.length : sample.length) +
      ' memories (' + mxTypeLine(counts.types) + '). Showing ' + memories.length + ' of them with ' + edges.length +
      ' links. Most important: ' + memories.slice(0, 5).map(function (m) { return '"' + m.title + '" (' + m.type + ', id ' + m.id + ')'; }).join('; ') +
      (counts.top_tags.length ? '. Top tags: ' + counts.top_tags.slice(0, 8).map(function (t) { return t.tag; }).join(', ') : '') + '.'
    : 'No memories in ' + scope + ' yet.'
};
