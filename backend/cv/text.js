'use strict';
/**
 * CV text extraction. PDF through pdf-parse, DOCX through mammoth, TXT read
 * straight through. Nothing here guesses: if a PDF has no text layer the caller
 * gets a plain sentence saying so instead of an empty profile.
 */
const path = require('path');

const SCAN_MESSAGE = 'This PDF has no text layer - it looks like a scan. Upload the original document or a text-based export.';
const MAX_BYTES = 5 * 1024 * 1024;

function fail(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function kindOf(filename, mimetype) {
  const ext = String(path.extname(filename || '')).toLowerCase();
  const type = String(mimetype || '').toLowerCase();
  if (ext === '.pdf' || type === 'application/pdf') return 'pdf';
  if (ext === '.docx' || type.includes('wordprocessingml')) return 'docx';
  if (ext === '.txt' || ext === '.md' || type === 'text/plain') return 'txt';
  if (ext === '.doc' || type === 'application/msword') return 'doc';
  return null;
}

function normalise(raw) {
  return String(raw || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function looksLikeText(text) {
  const letters = (text.match(/[A-Za-z\u0600-\u06ff]/g) || []).length;
  return letters >= 30;
}

async function extract(buffer, filename, mimetype) {
  if (!buffer || !buffer.length) throw fail(400, 'The upload was empty. Choose a PDF, DOCX or TXT file and try again.');
  if (buffer.length > MAX_BYTES) throw fail(413, 'The file is larger than 5MB. Trim the CV or export a smaller PDF.');
  const kind = kindOf(filename, mimetype);
  if (!kind) throw fail(400, 'Unsupported file type. Upload a PDF, DOCX or TXT file.');
  if (kind === 'doc') throw fail(400, 'Legacy .doc files are not supported. Save the file as .docx or PDF and upload it again.');

  if (kind === 'pdf') {
    let parsed;
    try {
      // the package entry of pdf-parse runs a debug harness when loaded outside a
      // parent module, so require the implementation directly
      const pdfParse = require('pdf-parse/lib/pdf-parse.js');
      parsed = await pdfParse(buffer);
    } catch (err) {
      throw fail(422, `That PDF could not be read (${err.message}). Try exporting it again or upload a DOCX.`);
    }
    const text = normalise(parsed.text);
    if (!looksLikeText(text)) throw fail(422, SCAN_MESSAGE);
    return { kind, text, pages: parsed.numpages || null, characters: text.length };
  }

  if (kind === 'docx') {
    let out;
    try {
      const mammoth = require('mammoth');
      out = await mammoth.extractRawText({ buffer });
    } catch (err) {
      throw fail(422, `That DOCX could not be read (${err.message}). Try saving it as PDF or TXT.`);
    }
    const text = normalise(out.value);
    if (!looksLikeText(text)) throw fail(422, 'That DOCX has no readable text. Check that the CV text is not inside images.');
    return { kind, text, characters: text.length };
  }

  const text = normalise(buffer.toString('utf8'));
  if (!looksLikeText(text)) throw fail(422, 'That TXT file has no readable text. Check the encoding and upload it again.');
  return { kind: 'txt', text, characters: text.length };
}

module.exports = { extract, kindOf, normalise, SCAN_MESSAGE, MAX_BYTES };
