// mind_explorer_search: memories matching a text query and/or type, tag, importance floor and Mind, plus the links
// between them, so the card draws a focused cluster. Tags are matched here (the list door has no tag filter).
var maps = mxTypeMaps();
var filters = mxFilters(params || {});
var limit = Math.min(Math.max(parseInt((params || {}).limit, 10) || 40, 1), 80);
if (filters.memory_type && !mxTypeId(maps, filters.memory_type)) {
  return { mode: 'search', filters: filters, memories: [], edges: [], type_counts: {}, top_tags: [], minds: [],
           known_types: Object.keys(maps.types).map(function (id) { return maps.types[id]; }).sort(),
           summary: 'There is no memory type "' + filters.memory_type + '". Known types: ' +
                    Object.keys(maps.types).map(function (id) { return maps.types[id]; }).sort().join(', ') + '.' };
}
var rows = listRecords('LlmMemory', mxListOptions(filters, filters.tag ? MX.SAMPLE : limit)).data
  .map(function (m) { return mxShape(m, maps); });
if (filters.tag) rows = rows.filter(function (m) { return m.tags.indexOf(filters.tag) >= 0; });
var matched = rows.length;
var memories = filters.query ? rows.slice(0, limit) : mxPick(rows, limit);
var edges = mxEdgesAmong(memories.map(function (m) { return m.id; }), maps);
var counts = mxCounts(memories);
var said = [];
if (filters.query) said.push('"' + filters.query + '"');
if (filters.memory_type) said.push('type ' + filters.memory_type);
if (filters.tag) said.push('tag #' + filters.tag);
if (filters.min_importance != null) said.push('importance >= ' + filters.min_importance);
if (filters.mind_id) said.push('mind ' + filters.mind_id);
var what = said.length ? said.join(', ') : 'everything';
return {
  mode: 'search',
  title: 'Search: ' + what,
  filters: filters,
  matched: matched,
  type_counts: counts.types,
  top_tags: counts.top_tags,
  minds: mxMinds(),
  memories: memories,
  edges: edges,
  summary: memories.length
    ? memories.length + ' memor' + (memories.length === 1 ? 'y' : 'ies') + ' match ' + what + ' (' + edges.length + ' links between them): ' +
      memories.slice(0, 10).map(function (m) { return '"' + m.title + '" (' + m.type + ', importance ' + m.importance + ', id ' + m.id + ')'; }).join('; ') + '.'
    : 'No memories match ' + what + '.'
};
