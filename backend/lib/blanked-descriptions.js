'use strict';
/*
 * A blanked description is applied, not merely recorded.
 *
 * database/registry/blanked-descriptions.json lists the rows whose description must not print - a
 * placeholder the provider never filled ("INSERT COURSE DESCRIPTION"), a description that is the
 * course's own title, a fragment of that title - and keeps the text that was there. Until now nothing
 * in the pipeline read it: registry-ids.js used it to check ids and run-report.js used it to print a
 * note, so the file was a record beside the work rather than a control on it, and a run wrote the
 * provider's text straight back onto the card. That is the same shape as a gate that diverts a row and
 * writes it nowhere: something that reads like a control and is not one.
 *
 * The row keeps its place in the catalogue. Only the line it should never have printed goes, and the
 * text stays in the registry entry beside the reason, so a person can still read what the provider
 * said and why it was taken off the card.
 */
function applyBlankedDescriptions(rows, doc) {
  const text = new Map();
  for (const entry of (doc && doc.rows) || []) {
    if (entry && entry.id) text.set(String(entry.id), String(entry.text || ''));
  }
  let blanked = 0;
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || !row.id) continue;
    const id = String(row.id);
    if (!text.has(id)) continue;
    const had = (row.description !== undefined && row.description !== null && String(row.description) !== '')
      || (row.description_full !== undefined && row.description_full !== null && String(row.description_full) !== '');
    if (row.description !== undefined) row.description = '';
    if (row.description_full !== undefined) row.description_full = '';
    // a blank is not a sourced excerpt, and saying it was sourced is the claim this removes
    if (row.descriptionSource !== undefined) delete row.descriptionSource;
    if (had) blanked += 1;
  }
  return { blanked, listed: text.size };
}

module.exports = { applyBlankedDescriptions };
