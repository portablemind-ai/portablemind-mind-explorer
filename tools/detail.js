// mind_explorer_detail: one memory in full and its direct neighbours (1-hop links, both directions).
var maps = mxTypeMaps();
var id = mxId((params || {}).id);
if (!id) return { mode: 'detail', found: false, memories: [], edges: [], summary: 'Give the id of a memory.' };
var record;
try { record = getRecord('LlmMemory', id).data; } catch (e) { record = null; }
if (!record) {
  return { mode: 'detail', found: false, focus_id: id, memories: [], edges: [],
           summary: 'Memory ' + id + ' was not found (it may be archived, private or not yours to read).' };
}
var focus = mxShape(record, maps, MX.FULL);
var links = [];
['source_memory_id', 'target_memory_id'].forEach(function (key) {
  var where = {}; where[key] = id;
  try { links = links.concat(listRecords('LlmMemoryReln', { search_query: { where: where }, limit: 60 }).data); } catch (e) { /* none */ }
});
var otherIds = [];
links.forEach(function (r) {
  var other = r.source_memory_id === id ? r.target_memory_id : r.source_memory_id;
  if (other !== id && otherIds.indexOf(other) < 0) otherIds.push(other);
});
var neighbours = otherIds.length
  ? listRecords('LlmMemory', { search_query: { where: { id: otherIds } }, limit: 100 }).data.map(function (m) { return mxShape(m, maps); })
  : [];
var live = {}; live[id] = true;
neighbours.forEach(function (m) { live[m.id] = true; });
var edges = links.filter(function (r) { return live[r.source_memory_id] && live[r.target_memory_id]; })
  .map(function (r) { return mxEdge(r, maps); });
return {
  mode: 'detail',
  found: true,
  title: focus.title,
  focus_id: id,
  focus: focus,
  memories: [focus].concat(neighbours),
  edges: edges,
  type_counts: mxCounts([focus].concat(neighbours)).types,
  summary: '"' + focus.title + '" (' + focus.type + ', importance ' + focus.importance + ', id ' + id + ')' +
    (focus.tags.length ? ' tags ' + focus.tags.join(', ') : '') + ': ' + mxText(focus.content || focus.description || '', 600) +
    (neighbours.length ? ' Linked to: ' + edges.map(function (e) {
      var other = e.source === id ? e.target : e.source;
      var m = neighbours.filter(function (n) { return n.id === other; })[0];
      return (e.source === id ? e.type + ' -> ' : '<- ' + e.type + ' ') + '"' + (m ? m.title : other) + '" (id ' + other + ')';
    }).join('; ') + '.' : ' No linked memories.')
};
