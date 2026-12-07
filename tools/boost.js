// mind_explorer_boost (a card's button): set a memory's importance (Pin / Boost / Lower) and optionally replace its
// tags or body. Importance and tags change the row in place; a new body is a new version of the memory (PortableMind
// keeps the old one as history), so the answer carries the id to follow. Refusals come back as { ok: false }.
var maps = mxTypeMaps();
var p = params || {};
var id = mxId(p.id);
if (!id) return { ok: false, error: 'Give the id of a memory.', summary: 'Give the id of a memory.' };
var changes = {}, said = [];
if (p.importance != null && String(p.importance) !== '') {
  changes.importance_score = mxImportance(p.importance, 0.5);
  said.push('importance ' + changes.importance_score);
}
if (p.tags != null) {
  changes.custom_fields = { tags: mxTags(p.tags) };
  said.push('tags ' + (changes.custom_fields.tags.join(', ') || '(none)'));
}
if (p.content != null && String(p.content).trim()) {
  changes.content = mxText(String(p.content).trim(), 20000);
  said.push('a new body');
}
if (!said.length) return { ok: false, id: id, error: 'Nothing to change.', summary: 'Nothing to change.' };
try {
  var saved = updateRecord('LlmMemory', id, changes).data;
  var memory = mxShape(saved, maps);
  return { ok: true, id: memory.id, replaced_id: memory.id !== id ? id : null, memory: memory,
           summary: 'Updated "' + memory.title + '" (id ' + memory.id + '): ' + said.join(', ') + '.' };
} catch (e) {
  return { ok: false, id: id, error: mxError(e), summary: 'Could not update memory ' + id + ': ' + mxError(e) };
}
