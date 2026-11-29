/* Small, dependency-free helpers shared by every module. */
window.SC = window.SC || {};

(function (SC) {
  'use strict';

  const BOOL_PROPS = new Set(['checked', 'disabled', 'hidden', 'selected', 'multiple', 'required', 'readOnly']);

  /** Create a DOM element. Children may be nodes, strings, arrays, null or false. */
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    let deferredValue;
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'value') deferredValue = v;
      else if (BOOL_PROPS.has(k)) el[k] = !!v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    appendChildren(el, children);
    if (deferredValue !== undefined) el.value = deferredValue;
    return el;
  }

  function appendChildren(el, children) {
    for (const c of children.flat(Infinity)) {
      if (c == null || c === false) continue;
      el.append(c instanceof Node ? c : String(c));
    }
  }

  function uid(prefix = 'id') {
    if (window.crypto && crypto.randomUUID) return `${prefix}_${crypto.randomUUID().slice(0, 13)}`;
    return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  }

  function debounce(fn, ms) {
    let t;
    const wrapped = (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
    wrapped.flush = (...args) => { clearTimeout(t); fn(...args); };
    return wrapped;
  }

  function getPath(obj, path) {
    return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
  }

  function setPath(obj, path, value) {
    const keys = path.split('.');
    const last = keys.pop();
    const target = keys.reduce((o, k) => (o[k] = o[k] || {}), obj);
    target[last] = value;
  }

  function isValidUrl(value) {
    try {
      const url = new URL(value);
      return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.includes('.');
    } catch {
      return false;
    }
  }

  /** Accept "example.org/page" as well as full URLs. Returns null when it cannot be a URL. */
  function normaliseUrl(raw) {
    const value = String(raw || '').trim();
    if (!value) return null;
    if (isValidUrl(value)) return value;
    if (!/^[a-z]+:/i.test(value) && isValidUrl(`https://${value}`)) return `https://${value}`;
    return null;
  }

  function hostOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
  }

  function formatDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  }

  function formatBytes(n) {
    if (!n && n !== 0) return '';
    const units = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
    return `${n.toFixed(i ? 1 : 0)} ${units[i]}`;
  }

  /** 83.4 -> "1:23" ; 3725 -> "1:02:05" */
  function formatTime(seconds) {
    if (seconds == null || seconds === '' || isNaN(seconds)) return '';
    const s = Math.max(0, Math.floor(Number(seconds)));
    const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
    const pad = (x) => String(x).padStart(2, '0');
    return hh ? `${hh}:${pad(mm)}:${pad(ss)}` : `${mm}:${pad(ss)}`;
  }

  /** "1:23" / "01:02:05" / "83" -> seconds, or null if it cannot be parsed. */
  function parseTime(text) {
    const t = String(text || '').trim();
    if (!t) return null;
    if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(t)) return null;
    return t.split(':').reduce((acc, part) => acc * 60 + Number(part), 0);
  }

  function wordCount(text) {
    const m = String(text || '').trim().match(/\S+/g);
    return m ? m.length : 0;
  }

  function downloadText(filename, text, type = 'text/plain') {
    const blob = new Blob([text], { type: `${type};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function slug(text) {
    return String(text || 'project').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
  }

  /* ---------- Reading script documents in the browser (no uploads to any server) ---------- */

  const SCRIPT_FILE_ACCEPT = '.txt,.md,.markdown,.text,.docx,.html,.htm,.srt,.vtt';

  async function readScriptFile(file) {
    const name = file.name.toLowerCase();
    if (name.endsWith('.docx')) return readDocx(file);
    if (name.endsWith('.doc') || name.endsWith('.pdf') || name.endsWith('.pages') || name.endsWith('.odt')) {
      throw new Error('This file type cannot be read in the browser yet. Please save it as .docx or .txt, or paste the text.');
    }
    const text = await file.text();
    if (name.endsWith('.html') || name.endsWith('.htm')) {
      const doc = new DOMParser().parseFromString(text, 'text/html');
      return (doc.body ? doc.body.innerText || doc.body.textContent : '').trim();
    }
    return text.replace(/\r\n/g, '\n');
  }

  /** Minimal .docx reader: finds word/document.xml in the zip and extracts paragraph text. */
  async function readDocx(file) {
    const buf = new Uint8Array(await file.arrayBuffer());
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    let eocd = -1;
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('This does not look like a valid .docx file.');
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const dec = new TextDecoder();
    for (let n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true);
      const compSize = dv.getUint32(p + 20, true);
      const nameLen = dv.getUint16(p + 28, true);
      const extraLen = dv.getUint16(p + 30, true);
      const commentLen = dv.getUint16(p + 32, true);
      const localOff = dv.getUint32(p + 42, true);
      const entryName = dec.decode(buf.subarray(p + 46, p + 46 + nameLen));
      if (entryName === 'word/document.xml') {
        const start = localOff + 30 + dv.getUint16(localOff + 26, true) + dv.getUint16(localOff + 28, true);
        const data = buf.subarray(start, start + compSize);
        let xmlBytes;
        if (method === 0) xmlBytes = data;
        else if (method === 8) {
          if (typeof DecompressionStream === 'undefined') {
            throw new Error('Your browser cannot unpack .docx files. Please save the script as .txt or paste it.');
          }
          const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
          xmlBytes = new Uint8Array(await new Response(stream).arrayBuffer());
        } else throw new Error('Unsupported .docx compression.');
        return docxXmlToText(dec.decode(xmlBytes));
      }
      p += 46 + nameLen + extraLen + commentLen;
    }
    throw new Error('No document text was found in this .docx file.');
  }

  function docxXmlToText(xml) {
    const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const out = [];
    for (const para of doc.getElementsByTagNameNS(W, 'p')) {
      let text = '';
      for (const node of para.getElementsByTagNameNS(W, '*')) {
        if (node.localName === 't') text += node.textContent;
        else if (node.localName === 'tab') text += '\t';
        else if (node.localName === 'br' || node.localName === 'cr') text += '\n';
      }
      out.push(text);
    }
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  SC.util = {
    h, uid, debounce, getPath, setPath, isValidUrl, normaliseUrl, hostOf,
    formatDate, formatBytes, formatTime, parseTime, wordCount, downloadText, slug,
    readScriptFile, SCRIPT_FILE_ACCEPT,
  };
})(window.SC);
