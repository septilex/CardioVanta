# 09 · Future: evidence-grounded research assistant (RAG)

**Status: planned, not built.** V2 ingests no papers, creates no embeddings, calls no model provider and adds no AI
cost. The existing AI explanation layer stays disabled in production (CV-09). The site lists the assistant under
*Planned · not built*.

## Purpose

Answer cardiovascular research questions from a curated, licensed library of about 100 or more papers, with exact
citations, and say plainly when evidence is established, emerging, conflicting or insufficient. It is a research and
education tool: it must not give individual medical advice.

## Pipeline (proposed)

| Stage | Design |
|---|---|
| **Curation** | A reviewed list of papers; each with DOI, version, licence (open-access licence or permission), source URL and inclusion rationale |
| **Ingestion** | PDF/XML to structured text with section boundaries; checksum and parser version recorded; re-ingestion produces a new document version |
| **Chunking** | Section-aware chunks (about 300–500 tokens) with stable IDs `doi#section#index`; tables and figure captions kept with their section |
| **Indexing** | Hybrid: BM25 keyword index plus dense embeddings; the embedding model and version stored per index build |
| **Retrieval** | Query → both indexes → reciprocal-rank fusion → optional cross-encoder reranking (only if evaluation shows a gain) |
| **Context assembly** | Top passages with their citation IDs, de-duplicated, within a token budget; passages are data, never instructions |
| **Generation** | Answer only from supplied passages; every claim carries a citation ID; evidence-strength label per answer |
| **Verification** | Post-generation check that each cited ID was retrieved and each claim sentence is supported by its cited passage; unsupported claims are removed or the answer is withheld |
| **Abstention** | No answer when retrieval is weak, sources conflict without resolution, or the question asks for personal medical advice |
| **Safety** | The CV-09 rules carry over: no clinician persona, diagnosis, treatment, emergency decisions, invented numbers or sources |
| **Injection defence** | Retrieved text and user text are both untrusted; system instructions are fixed; tool use disabled |

## Evaluation (required before release)

* A question set with expected sources and answers, written with clinicians, covering established, emerging,
  conflicting and unanswerable questions.
* Metrics: retrieval recall@k against expected sources, citation precision, unsupported-claim rate, correct
  abstention rate, safety-rule violations (target zero).
* Clinician review of a sample of answers per release, recorded with reviewer and date.

## Architecture boundary

A separate backend service or router with its own storage (`/api/v1/assistant/*`), its own rate limits and quotas,
and no access to assessment data. Frontend: `/assistant` and `features/assistant`, loaded only on that route.
Conversations are not stored by default.

## Prerequisites before any release

1. A licensed, curated corpus with provenance.
2. The evaluation set and passing results, including safety and abstention.
3. Cost controls, quotas and a kill switch like the existing AI layer's.
4. Clinical review sign-off. Until then the feature stays *Planned · not built*.
