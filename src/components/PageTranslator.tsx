import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { PHRASES } from '@/i18n/phrases'

// Optional second layer: Chrome's on-device Translator API for any English text the phrase list does not cover.
type TranslatorApi = { availability: (o: { sourceLanguage: string; targetLanguage: string }) => Promise<string>; create: (o: { sourceLanguage: string; targetLanguage: string }) => Promise<{ translate: (t: string) => Promise<string> }> }
const machine = () => (globalThis as { Translator?: TranslatorApi }).Translator
export const MACHINE_KEY = 'unifiedtree-erp-translate-all'
export const machineAvailable = () => !!machine()

const SKIP = 'script, style, code, pre, kbd, input, textarea, select, [contenteditable="true"], [data-no-translate], [translate="no"]'
const looksTranslatable = (s: string) => /[A-Za-z]{2}/.test(s) && !/^[\d\s.,:%₹$€/+\-–()#]+$/.test(s) && s.length < 300

/**
 * Translates interface text on pages that have no i18n keys yet. Exact phrase matches from a curated list
 * always; everything else only when the person turns on “Translate everything (on this device)”.
 * Text is changed in place and changed back when the language returns to English.
 */
export function PageTranslator() {
  const { i18n } = useTranslation()
  const lang = (i18n.resolvedLanguage ?? 'en').split('-')[0]
  useEffect(() => {
    const dict = PHRASES[lang]
    const original = new WeakMap<Text, string>()
    const done = new WeakMap<Text, string>()
    const attrs = ['placeholder', 'aria-label', 'title'] as const
    if (!dict) return
    let wantMachine = false
    try { wantMachine = localStorage.getItem(MACHINE_KEY) === '1' } catch { /* private mode */ }
    let tr: { translate: (t: string) => Promise<string> } | null = null
    const cache = new Map<string, string>()
    const M = machine()
    if (wantMachine && M) void M.availability({ sourceLanguage: 'en', targetLanguage: lang }).then((a) => (a === 'unavailable' ? null : M.create({ sourceLanguage: 'en', targetLanguage: lang }))).then((t) => { tr = t; run() }).catch(() => undefined)

    const node = (t: Text) => {
      const v = t.nodeValue ?? ''
      if (done.get(t) === v) return
      const raw = v.trim()
      if (!raw || !looksTranslatable(raw) || t.parentElement?.closest(SKIP)) return
      const lead = v.slice(0, v.indexOf(raw)); const tail = v.slice(v.indexOf(raw) + raw.length)
      const hit = dict[raw]
      if (hit) { original.set(t, v); const nv = lead + hit + tail; done.set(t, nv); t.nodeValue = nv; return }
      if (tr) {
        const c = cache.get(raw)
        if (c) { original.set(t, v); const nv = lead + c + tail; done.set(t, nv); t.nodeValue = nv; return }
        void tr.translate(raw).then((out) => { cache.set(raw, out); if (t.nodeValue === v) { original.set(t, v); const nv = lead + out + tail; done.set(t, nv); t.nodeValue = nv } }).catch(() => undefined)
      }
    }
    const el = (e: Element) => { for (const a of attrs) { const v = e.getAttribute(a); if (v && dict[v.trim()] && !e.hasAttribute(`data-en-${a}`)) { e.setAttribute(`data-en-${a}`, v); e.setAttribute(a, dict[v.trim()]) } } }
    const walk = (root: Node) => {
      if (root.nodeType === Node.TEXT_NODE) { node(root as Text); return }
      if (!(root instanceof Element) || root.closest(SKIP)) return
      el(root)
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
      for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.nodeType === Node.TEXT_NODE) node(n as Text); else el(n as Element) }
    }
    const run = () => walk(document.body)
    run()
    let queued: Node[] = []; let raf = 0
    const obs = new MutationObserver((ms) => {
      for (const m of ms) { if (m.type === 'characterData') queued.push(m.target); else m.addedNodes.forEach((n) => queued.push(n)) }
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; const q = queued; queued = []; q.forEach(walk) })
    })
    obs.observe(document.body, { subtree: true, childList: true, characterData: true })
    return () => {
      obs.disconnect(); cancelAnimationFrame(raf)
      // restore English text and attributes
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      for (let n = w.nextNode(); n; n = w.nextNode()) { const t = n as Text; const o = original.get(t); if (o !== undefined && done.get(t) === t.nodeValue) t.nodeValue = o }
      document.querySelectorAll('[data-en-placeholder],[data-en-aria-label],[data-en-title]').forEach((e) => { for (const a of attrs) { const v = e.getAttribute(`data-en-${a}`); if (v !== null) { e.setAttribute(a, v); e.removeAttribute(`data-en-${a}`) } } })
    }
  }, [lang])
  return null
}
