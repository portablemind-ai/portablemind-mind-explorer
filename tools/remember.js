// mind_explorer_remember (the card's "+ Remember" form): store a new memory in the workspace.
var maps = mxTypeMaps();
var p = params || {};
var title = mxText(String(p.title || '').trim(), 300);
var content = mxText(String(p.content || '').trim(), 20000);
if (!title && !content) return { ok: false, error: 'Give the memory a title or some content.', summary: 'Nothing to remember.' };
if (!title) title = mxText(content.split('\n')[0], 120);
var type = String(p.memory_type || 'fact').toLowerCase();
var typeId = mxTypeId(maps, type);
if (!typeId) {
  return { ok: false, error: 'Unknown memory type "' + type + '".',
           summary: 'Unknown memory type "' + type + '". Known: ' + Object.keys(maps.types).map(function (k) { return maps.types[k]; }).sort().join(', ') + '.' };
}
var attributes = {
  title: title,
  llm_memory_type_id: typeId,
  importance_score: mxImportance(p.importance, 0.6),
  custom_fields: { content: content || title, tags: mxTags(p.tags || []), created_via: 'mind_explorer' }
};
var mindId = mxId(p.mind_id);
if (mindId) attributes.llm_mind_id = mindId;
try {
  var saved = createRecord('LlmMemory', attributes).data;
  var memory = mxShape(saved, maps);
  return { ok: true, id: memory.id, memory: memory,
           summary: 'Remembered "' + memory.title + '" as a ' + memory.type + ' (importance ' + memory.importance + ', id ' + memory.id + ').' };
} catch (e) {
  return { ok: false, error: mxError(e), summary: 'Could not remember that: ' + mxError(e) };
}
