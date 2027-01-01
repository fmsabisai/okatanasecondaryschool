/**
 * Okatana school assistant — retrieval service with zero-hallucination guardrails.
 *
 * How an answer is produced:
 *   1. The knowledge base is loaded from public/data/school_kb.json plus any
 *      published entries the principal has added in the dashboard (knowledgeBase collection).
 *   2. Every entry is split into passages. Each passage is embedded in the browser
 *      with the all-MiniLM-L6-v2 sentence-embedding model (Transformers.js, ONNX/WebAssembly).
 *      Embeddings are cached in localStorage, keyed by a hash of the knowledge base, so
 *      they are computed once per knowledge-base version per device.
 *   3. A question is embedded the same way and compared to every passage by cosine
 *      similarity. A BM25 keyword score is blended in so that exact names
 *      ("Oshindonga", "Hango") are never missed. If the embedding model cannot load
 *      (offline, very old browser), the assistant runs on BM25 alone with a stricter threshold.
 *   4. Guardrails: the best passage must clear a minimum score AND share at least one
 *      meaningful word with the question (or be a very strong semantic match). Otherwise
 *      the assistant does not answer and gives the school office contact details instead.
 *   5. The reply is extractive: it is the retrieved passage text itself, quoted with its
 *      source. No text is generated, so the assistant cannot invent facts.
 */

import { guideAnswer } from '../data/guide.js';
import { lms } from './lmsService.js';

const MODEL_ID = 'Xenova/all-MiniLM-L6-v2';
const KB_URL = `${import.meta.env.BASE_URL || '/'}data/school_kb.json`;
const EMBEDDING_CACHE_PREFIX = 'okatana.kb.embeddings.';
const MAX_PASSAGE_CHARACTERS = 520;

const configuredMinimum = Number(import.meta.env?.VITE_RAG_MIN_SCORE);
export const MIN_HYBRID_SCORE = Number.isFinite(configuredMinimum) && configuredMinimum > 0 ? configuredMinimum : 0.5;
const STRONG_SEMANTIC_SCORE = 0.68;
const MIN_LEXICAL_ONLY_SCORE = 0.55;
const SECOND_PASSAGE_RATIO = 0.92;

const STOPWORDS = new Set(
  (
    'a about above after again against all am an and any are as at be because been before being below between both but by can ' +
    'could did do does doing down during each few for from further had has have having he her here hers herself him himself his ' +
    'how i if in into is it its itself just let me more most my myself no nor not now of off on once only or other our ours ' +
    'ourselves out over own same she should so some such than that the their theirs them themselves then there these they this ' +
    'those through to too under until up very was we were what when where which while who whom why will with would you your ' +
    'yours yourself yourselves tell please know want need like get okatana school secondary ss oss sss hi hello hey thanks thank ' +
    'much many also there s t can could may might'
  ).split(/\s+/)
);

const GREETING_PATTERN = /^(hi|hello|hey|good (morning|afternoon|evening)|greetings|howzit|wa lalapo|wa uhala po|halo)[!. ]*$/i;
const THANKS_PATTERN = /^(thanks|thank you|ok thanks|okay thank you|tangi|tangi unene)[!. ]*$/i;

let knowledgeBase = null;
let passages = [];
let lexicalIndex = null;
let passageEmbeddings = null;
let extractorPromise = null;
let embeddingStatus = 'idle';
let loadPromise = null;
const statusListeners = new Set();

// ---------------------------------------------------------------------------
// Text utilities
// ---------------------------------------------------------------------------

function stem(token) {
  if (token.length > 5 && token.endsWith('ing')) return token.slice(0, -3);
  if (token.length > 4 && token.endsWith('ies')) return `${token.slice(0, -3)}y`;
  if (token.length > 4 && token.endsWith('es') && !token.endsWith('ses')) return token.slice(0, -2);
  if (token.length > 3 && token.endsWith('s') && !token.endsWith('ss')) return token.slice(0, -1);
  if (token.length > 4 && token.endsWith('ed')) return token.slice(0, -2);
  return token;
}

export function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token && !STOPWORDS.has(token))
    .map(stem)
    .filter((token) => token.length > 1 || /\d/.test(token));
}

function splitSentences(text) {
  return String(text)
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"])/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

function hashString(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function cosine(vectorA, vectorB) {
  let dot = 0;
  for (let index = 0; index < vectorA.length; index += 1) {
    dot += vectorA[index] * vectorB[index];
  }
  return dot;
}

// ---------------------------------------------------------------------------
// Passage building
// ---------------------------------------------------------------------------

export function buildPassages(entries) {
  const result = [];
  entries.forEach((entry) => {
    const sentences = splitSentences(entry.content);
    let current = [];
    let currentLength = 0;
    let part = 0;
    const flush = () => {
      if (current.length === 0) return;
      const content = current.join(' ');
      result.push({
        id: `${entry.id}#${part}`,
        entryId: entry.id,
        title: entry.title,
        category: entry.category,
        source: entry.source || 'Okatana Secondary School',
        content,
        keywords: entry.keywords || [],
        embedText: `${entry.title}. ${content}`
      });
      part += 1;
      current = [];
      currentLength = 0;
    };
    sentences.forEach((sentence) => {
      if (currentLength + sentence.length > MAX_PASSAGE_CHARACTERS && current.length > 0) {
        flush();
      }
      current.push(sentence);
      currentLength += sentence.length + 1;
    });
    flush();
  });
  return result;
}

// ---------------------------------------------------------------------------
// BM25 keyword index
// ---------------------------------------------------------------------------

export function buildLexicalIndex(passageList) {
  const documents = passageList.map((passage) => {
    const tokens = [
      ...tokenize(passage.content),
      ...tokenize(passage.title),
      ...tokenize(passage.title),
      ...passage.keywords.flatMap((keyword) => {
        const keywordTokens = tokenize(keyword);
        return [...keywordTokens, ...keywordTokens, ...keywordTokens];
      })
    ];
    const frequencies = new Map();
    tokens.forEach((token) => frequencies.set(token, (frequencies.get(token) || 0) + 1));
    const keywordTokens = new Set(
      passage.keywords.filter((keyword) => !keyword.trim().includes(' ')).flatMap((keyword) => tokenize(keyword))
    );
    return { length: tokens.length, frequencies, keywordTokens, phrases: passage.keywords.map((keyword) => keyword.toLowerCase()) };
  });
  const documentFrequency = new Map();
  documents.forEach((document) => {
    document.frequencies.forEach((count, token) => documentFrequency.set(token, (documentFrequency.get(token) || 0) + 1));
  });
  const averageLength = documents.reduce((total, document) => total + document.length, 0) / Math.max(documents.length, 1);
  return { documents, documentFrequency, averageLength, total: documents.length };
}

export function lexicalScores(index, question) {
  const queryTokens = [...new Set(tokenize(question))];
  const lowered = String(question).toLowerCase();
  const k1 = 1.4;
  const b = 0.75;
  return index.documents.map((document) => {
    let score = 0;
    let matched = 0;
    queryTokens.forEach((token) => {
      const frequency = document.frequencies.get(token);
      if (!frequency) return;
      matched += 1;
      const df = index.documentFrequency.get(token) || 0;
      const idf = Math.log(1 + (index.total - df + 0.5) / (df + 0.5));
      score += idf * ((frequency * (k1 + 1)) / (frequency + k1 * (1 - b + (b * document.length) / index.averageLength)));
    });
    const phraseHit = document.phrases.some((phrase) => phrase.includes(' ') && lowered.includes(phrase));
    if (phraseHit) score += 2;
    // A question word that is one of the entry's curated single-word keywords is a strong signal.
    const keywordHits = queryTokens.filter((token) => document.keywordTokens.has(token)).length;
    score += keywordHits * 1.5;
    const coverage = queryTokens.length ? matched / queryTokens.length : 0;
    // Saturating normalisation into 0..1 so it can be blended with cosine similarity.
    const normalized = (score / (score + 4)) * (0.5 + 0.5 * coverage);
    return { raw: score, normalized, matched, queryTokenCount: queryTokens.length };
  });
}

// ---------------------------------------------------------------------------
// Embeddings
// ---------------------------------------------------------------------------

function notifyStatus() {
  statusListeners.forEach((listener) => listener(embeddingStatus));
}

export function onAssistantStatus(listener) {
  statusListeners.add(listener);
  listener(embeddingStatus);
  return () => statusListeners.delete(listener);
}

async function getExtractor() {
  if (!extractorPromise) {
    embeddingStatus = 'loading-model';
    notifyStatus();
    extractorPromise = (async () => {
      const transformers = await import('@huggingface/transformers');
      transformers.env.allowLocalModels = false;
      transformers.env.useBrowserCache = true;
      return transformers.pipeline('feature-extraction', MODEL_ID, { dtype: 'q8' });
    })();
  }
  return extractorPromise;
}

async function embedTexts(texts) {
  const extractor = await getExtractor();
  const vectors = [];
  const batchSize = 8;
  for (let start = 0; start < texts.length; start += batchSize) {
    const batch = texts.slice(start, start + batchSize);
    const output = await extractor(batch, { pooling: 'mean', normalize: true });
    const dimension = output.dims[output.dims.length - 1];
    for (let row = 0; row < batch.length; row += 1) {
      vectors.push(Float32Array.from(output.data.slice(row * dimension, (row + 1) * dimension)));
    }
  }
  return vectors;
}

function encodeVectors(vectors) {
  const dimension = vectors[0] ? vectors[0].length : 0;
  const flat = new Float32Array(vectors.length * dimension);
  vectors.forEach((vector, index) => flat.set(vector, index * dimension));
  const bytes = new Uint8Array(flat.buffer);
  let binary = '';
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
  return JSON.stringify({ dimension, count: vectors.length, data: window.btoa(binary) });
}

function decodeVectors(serialized) {
  const parsed = JSON.parse(serialized);
  const binary = window.atob(parsed.data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  const flat = new Float32Array(bytes.buffer);
  const vectors = [];
  for (let row = 0; row < parsed.count; row += 1) {
    vectors.push(flat.slice(row * parsed.dimension, (row + 1) * parsed.dimension));
  }
  return vectors;
}

async function preparePassageEmbeddings() {
  const signature = hashString(`${MODEL_ID}|${passages.map((passage) => passage.embedText).join('\n')}`);
  const cacheKey = `${EMBEDDING_CACHE_PREFIX}${signature}`;
  try {
    const cached = window.localStorage.getItem(cacheKey);
    if (cached) {
      const vectors = decodeVectors(cached);
      if (vectors.length === passages.length) {
        passageEmbeddings = vectors;
        await getExtractor();
        embeddingStatus = 'ready';
        notifyStatus();
        return;
      }
    }
  } catch (error) {
    // Cache unreadable; embeddings are recomputed below.
  }

  embeddingStatus = 'indexing';
  notifyStatus();
  passageEmbeddings = await embedTexts(passages.map((passage) => passage.embedText));
  try {
    Object.keys(window.localStorage)
      .filter((key) => key.startsWith(EMBEDDING_CACHE_PREFIX))
      .forEach((key) => window.localStorage.removeItem(key));
    window.localStorage.setItem(cacheKey, encodeVectors(passageEmbeddings));
  } catch (error) {
    // Storage full or blocked: embeddings stay in memory for this visit.
  }
  embeddingStatus = 'ready';
  notifyStatus();
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

export async function loadKnowledgeBase() {
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    const response = await fetch(KB_URL, { cache: 'no-cache' });
    if (!response.ok) throw new Error('The school knowledge base could not be loaded.');
    knowledgeBase = await response.json();

    let schoolEntries = [];
    try {
      schoolEntries = await lms.getKnowledgeEntries();
    } catch (error) {
      console.warn('Dashboard knowledge entries unavailable; using the bundled knowledge base only:', error.message);
    }

    const entries = [
      ...knowledgeBase.entries,
      ...schoolEntries.map((entry) => ({
        id: `school-${entry.id}`,
        category: entry.category,
        title: entry.title,
        content: entry.content,
        keywords: entry.keywords || [],
        source: entry.source || 'Okatana Secondary School office'
      }))
    ];
    passages = buildPassages(entries);
    lexicalIndex = buildLexicalIndex(passages);

    preparePassageEmbeddings().catch((error) => {
      console.warn('Semantic search unavailable; the assistant will use keyword search:', error);
      passageEmbeddings = null;
      embeddingStatus = 'keyword-only';
      notifyStatus();
    });

    return { entries, passages };
  })();
  try {
    return await loadPromise;
  } catch (error) {
    loadPromise = null;
    throw error;
  }
}

export function getFallbackContact() {
  return (
    (knowledgeBase && knowledgeBase.fallbackContact) || {
      message: "I don't have verified information about that yet. Please contact the Okatana Secondary School office directly.",
      phone: '065 221 310',
      whatsapp: '+264 81 124 2326',
      email: 'info@okatanass.com',
      postal: 'Private Bag 5544, Oshakati'
    }
  );
}

function fallbackAnswer(reason) {
  const contact = getFallbackContact();
  return {
    answered: false,
    reason,
    text: `${contact.message} Phone: ${contact.phone} · WhatsApp: ${contact.whatsapp} · Email: ${contact.email}`,
    sources: [],
    contact
  };
}

// ---------------------------------------------------------------------------
// Retrieval and answering
// ---------------------------------------------------------------------------

/**
 * Pure ranking function (exported for tests). Combines cosine similarity and BM25.
 * Returns passages sorted by score with the guardrail decision for the top one.
 */
export function rankPassages({ passageList, index, question, semanticScores }) {
  const lexical = lexicalScores(index, question);
  const ranked = passageList.map((passage, position) => {
    const semantic = semanticScores ? semanticScores[position] : null;
    const keyword = lexical[position];
    const score = semantic === null ? keyword.normalized : 0.75 * semantic + 0.25 * keyword.normalized;
    return { passage, score, semantic, keyword };
  });
  ranked.sort((a, b) => b.score - a.score);
  return ranked;
}

function passesKeywordGuardrail(candidate) {
  const coverage = candidate.keyword.queryTokenCount ? candidate.keyword.matched / candidate.keyword.queryTokenCount : 0;
  return candidate.keyword.normalized >= MIN_LEXICAL_ONLY_SCORE || (candidate.keyword.raw >= 3 && coverage >= 0.5);
}

export function passesGuardrails(top, semanticAvailable) {
  if (!top) return false;
  if (semanticAvailable) {
    const sharesWords = top.keyword.matched > 0;
    // Semantic mode is never looser than keyword mode about off-topic questions: it needs
    // a blended score plus a shared word, a very strong semantic match, or a keyword-mode pass.
    return (top.score >= MIN_HYBRID_SCORE && sharesWords) || top.semantic >= STRONG_SEMANTIC_SCORE || (sharesWords && passesKeywordGuardrail(top));
  }
  return passesKeywordGuardrail(top);
}

export async function askAssistant(question) {
  const trimmed = String(question || '').trim();
  if (!trimmed) {
    return { answered: false, reason: 'empty', text: 'Please type a question about Okatana Secondary School.', sources: [] };
  }
  if (trimmed.length > 500) {
    return { answered: false, reason: 'too-long', text: 'Please ask a shorter question (up to 500 characters).', sources: [] };
  }
  if (GREETING_PATTERN.test(trimmed)) {
    return {
      answered: true,
      reason: 'greeting',
      text: 'Hello! I can answer questions about Okatana Secondary School — subjects, grades offered, admissions, the hostel, contact details, school leadership and how to use the portal. What would you like to know?',
      sources: []
    };
  }
  if (THANKS_PATTERN.test(trimmed)) {
    return { answered: true, reason: 'thanks', text: "You're welcome. Is there anything else about Okatana Secondary School I can help with?", sources: [] };
  }

  const shown = guideAnswer(trimmed);
  if (shown) return shown;

  await loadKnowledgeBase();
  if (tokenize(trimmed).length === 0) {
    return fallbackAnswer('no-content-words');
  }

  let semanticScores = null;
  if (passageEmbeddings && embeddingStatus === 'ready') {
    try {
      const [queryVector] = await embedTexts([trimmed]);
      semanticScores = passageEmbeddings.map((vector) => cosine(queryVector, vector));
    } catch (error) {
      console.warn('Question embedding failed; using keyword search:', error);
      semanticScores = null;
    }
  }

  const ranked = rankPassages({ passageList: passages, index: lexicalIndex, question: trimmed, semanticScores });
  const top = ranked[0];
  if (!passesGuardrails(top, semanticScores !== null)) {
    return fallbackAnswer('below-threshold');
  }

  const selected = [top];
  const second = ranked.find(
    (candidate) => candidate.passage.entryId !== top.passage.entryId && candidate.score >= top.score * SECOND_PASSAGE_RATIO
  );
  if (second && passesGuardrails(second, semanticScores !== null)) {
    selected.push(second);
  }

  return {
    answered: true,
    reason: 'retrieved',
    text: selected.map((candidate) => candidate.passage.content).join('\n\n'),
    sources: selected.map((candidate) => ({
      title: candidate.passage.title,
      source: candidate.passage.source,
      score: Math.round(candidate.score * 100) / 100
    })),
    mode: semanticScores ? 'semantic' : 'keyword'
  };
}

/** Knowledge entries for one category, used by the Hostel and Extra-Curricular pages. */
export async function getEntriesByCategory(category) {
  const { entries } = await loadKnowledgeBase();
  return entries.filter((entry) => entry.category === category);
}

export function getAssistantStatus() {
  return embeddingStatus;
}
