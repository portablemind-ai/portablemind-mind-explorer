// mind_explorer_archive (a card's button): retire a stale memory. It leaves recall and every list, archived with the
// reason "forgotten" — not erased: PortableMind's memory editor can still restore it.
var p = params || {};
var id = mxId(p.id);
if (!id) return { ok: false, error: 'Give the id of a memory.', summary: 'Give the id of a memory.' };
try {
  var saved = updateRecord('LlmMemory', id, { archived_at: new Date().toISOString(), archived_reason: 'forgotten' }).data;
  return { ok: true, id: id, archived_at: saved.archived_at,
           summary: 'Archived "' + mxText(saved.title, 200) + '" (id ' + id + '). It no longer appears in recall.' };
} catch (e) {
  return { ok: false, id: id, error: mxError(e), summary: 'Could not archive memory ' + id + ': ' + mxError(e) };
}
