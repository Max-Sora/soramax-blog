# Hardware diagnosis

The Diagnosis route uses Local Triage. It runs in the browser against the Hardware Atlas knowledge base and synthetic cases. It scans for known component names, reported symptoms and contextual phrases such as hardware swaps, driver changes and failures under load. The interface shows the original matched phrases and the features shared by each hypothesis or case. Results prioritize observed symptoms, then module and condition matches. Scores order the results and do not represent probabilities.

The same function accepts manual module, symptom and fault context from Atlas or Case Explorer. Recognized text takes precedence over a manual choice in the same category. A manually selected hypothesis remains visible as a user-provided lead. When the description offers no recognizable clues, the page asks for more information and identifies any results based on manual context. The vocabulary covers common English terms and selected Chinese terms. It does not interpret unrestricted natural language, infer complex sequences or read device telemetry.

Public RSS is a separate research data source. The site identifies its snapshot timestamp or reports an unavailable snapshot. Hardware examples remain synthetic in either research data mode.

## Future AI-assisted diagnosis

Keep the local retrieval step. A future provider can accept a description and the resulting case and failure-mode IDs, then return candidate explanations with citations to those IDs and questions that would distinguish the candidates. Validate the returned IDs and schema before rendering. The local workflow can continue to operate if the provider is unavailable.

A Cloudflare Worker or another protected serverless endpoint can hold provider credentials in server secrets. For a public rollout, authenticate callers, apply per-user and global rate limits, enforce request-size and token limits, cap spending, and validate input and output. Keep API keys out of Git, client bundles and public Astro environment variables. OpenAI API access uses separately provisioned credentials and billing from a ChatGPT subscription. No AI provider is currently configured.
