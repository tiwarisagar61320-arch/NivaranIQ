import { GoogleGenAI } from '@google/genai';

export interface ClusterBriefInput {
  clusterCode: string;
  title: string;
  category: string;
  complaintCount: number;
  confidenceScore: number;
  probableCause: string;
  alternatives: string[];
  evidence: Array<{ title: string; detail: string; metric_value: string }>;
  sampleComplaints: Array<{ code: string; description: string; ward: string }>;
}

export async function generateEvidenceGroundedBrief(
  input: ClusterBriefInput
): Promise<{ brief: string; modelUsed: string; grounded: boolean }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured in the server environment. Configure it in Settings > Secrets to generate LLM briefs.'
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const prompt = `You are an engineering analyst for NivaranIQ, a Bhopal municipal water supply grievance intelligence platform.
Analyze ONLY the verified database evidence provided below. Never invent sensor readings, pipeline diameters, field logs, or facts not present in the input. Never present statistical correlation or text similarity as proven physical causation.

Cluster: ${input.clusterCode} — ${input.title}
Category: ${input.category}
Clustered Complaints: ${input.complaintCount} (Synthetic Demo Data)
Model Confidence Score: ${Math.round(input.confidenceScore * 100)}%
Initial Hypothesis: ${input.probableCause}

Alternative Explanations:
${input.alternatives.map((a, i) => `${i + 1}. ${a}`).join('\n')}

Database Evidence Signals:
${input.evidence.map((e) => `- ${e.title} (${e.metric_value}): ${e.detail}`).join('\n')}

Sample Citizen Reports:
${input.sampleComplaints.map((c) => `- [${c.code} · ${c.ward}] ${c.description}`).join('\n')}

Produce a concise, plain-text engineering brief (max 180 words) with three short sections:
1. Observed Pattern Summary (strictly citing the metrics above)
2. Diagnostic Field Checks Recommended (3 actionable physical verification steps for a field engineer)
3. Epistemic Caution (one sentence noting why field verification is required to distinguish probable cause from alternatives).`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
  });

  const text = (response.text ?? '').trim();
  if (!text) {
    throw new Error('Gemini returned an empty response.');
  }

  return {
    brief: text,
    modelUsed: 'gemini-4-hydrogen',
    grounded: true,
  };
}
