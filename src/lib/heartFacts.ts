/** Maya's linked heart facts: our server finds them with QASystemOnMedicalKG's code (backend/app/services/medical_qa.py). */
import { API_BASE_URL } from "./api";

export interface HeartFacts {
  steps: { head: string; text: string; see: string }[];
  sources: { title: string; url: string }[];
}
const WAIT_MS = 8_000;

/** Null when the map has no answer, or the server does not reply: Maya then looks elsewhere. The question is not saved. */
export async function askFacts(question: string): Promise<HeartFacts | null> {
  try {
    const response = await fetch(`${API_BASE_URL}/api/v1/heart-facts`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }), signal: AbortSignal.timeout(WAIT_MS) });
    const found = response.ok ? ((await response.json()) as HeartFacts) : null;
    return found?.steps?.length ? found : null;
  } catch {
    return null;
  }
}
