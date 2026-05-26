# Product Scope

## Goal

Build a demonstrable H5 AI creation platform for the challenge topic: "viral structure transfer engine." The system should show how a high-performing short-video structure can be extracted from a sample, adapted to new content, checked against available materials, and turned into a new short-video plan.

## MVP Output

The first version must produce:

- sample structure cards;
- mapped new-content slots;
- material gap report;
- completion strategy suggestions;
- script and storyboard beats;
- timeline draft;
- packaging suggestions;
- before/after mapping that judges can inspect.

The first version does not need to render a final video file. Rendered demo video can be added later through Remotion and FFmpeg after the timeline protocol stabilizes.

## Supported Content Templates

- Hometown record / local-life visit.
- Emotional resonance / minimalist healing.
- Knowledge explainer / career skill.

Each template uses the same shared schema. Only slot rules, tone, and prompt wording should differ.

## Non-Goals For MVP

- No claim of full video semantic understanding from raw video alone.
- No claim of RAG unless a retriever, indexed knowledge base, and citation flow are implemented.
- No claim of multi-agent execution unless independent agents and coordination state are implemented.
- No secret keys or private material committed to the repository.
