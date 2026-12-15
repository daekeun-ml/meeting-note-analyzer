# Meeting downloads

Open a meeting with an analysis result and use the single row of three buttons under **회의 자료 다운로드**, above the result tabs.

| Button | File contents |
| --- | --- |
| 요약 HTML | One standalone HTML file with the meeting summary, decision reasoning when available, agenda, follow-ups, topic summaries and mind map |
| 회의록 MD | Meeting summary and decision quotes, agenda background/discussions/decisions/open questions, and follow-ups with owners, due dates and priorities, in one file |
| 전사 요약 MD | Overview, topic summaries and time ranges, keywords, transcription review notes and glossary |

The transcript summary uses the existing topic analysis; it does not generate a new summary or include every utterance. Use the transcript tab's existing downloads for the full transcript.

The summary tab opens with a PNG containing a takeaway, topic-specific bullet groups, and a comparison table when the meeting compared alternatives on multiple criteria. A detailed meeting typically includes 12–20 points or comparison rows covering trade-offs, constraints, rollout steps and responsibilities. Short meetings use as many points as the record supports. When an owner opens a completed meeting, the API asks the configured Bedrock Haiku model to write the slide from its published analysis. It caches validated text alongside the meeting results and reuses it until the source, model or instructions change. This applies to existing meetings as well. While preparing the slide, or when offline, the browser can use complete short points from the stored analysis. Every selected bullet wraps in full. Use **슬라이드 크게 보기** to read it at full size. The same PNG is embedded in the downloaded HTML for offline viewing and printing.

The HTML works offline and includes its own styles and scripts. Five tabs show the summary, agenda, follow-ups, transcript summary and mind map. The mind map displays the stored meeting hierarchy with collapsible branches. Older meetings without a saved map show an empty-state message. Arrow keys, Home and End switch tabs. Search and disclosure controls apply to the current tab; switching tabs clears the search but preserves checkbox selections. Printing includes all tabs and content, including collapsed or search-filtered sections, and restores the previous view afterward.

Participants have consistent colors, geometric symbols and speaker IDs across the participant list, agenda, action owners and evidence. Recorded evidence appears as blockquotes with the speaker and timestamp; evidence references without quoted text are not turned into invented quotations. Markdown also uses quote blocks for available evidence. Ordinary prose keeps its parentheses, periods and technical identifiers without unnecessary backslashes; HTML and link/image syntax remain guarded.

Checkboxes track reviewed follow-ups for the current viewing session. Checkbox changes do not update the application and reset when the file is reopened. The meeting Markdown bundles summary, agenda and follow-ups; the transcript summary is a separate download.

Exports use the current meeting title and speaker labels. Older meetings can be downloaded without generating a brief. Where a decision's rationale is not recorded, the export says so instead of presenting unverified reasoning.

Files are generated in the browser from the already loaded analysis result. The exporter does not attach application credentials, signed recording links, external scripts or remote styles. Meeting text is escaped before inclusion in HTML or Markdown. The downloaded file is a snapshot; subsequent edits in the app do not update it.
