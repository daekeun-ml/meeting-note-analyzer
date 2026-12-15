# Meeting downloads

Open a meeting with an analysis result and use **회의 자료 다운로드** above the result tabs.

| Button | File contents |
| --- | --- |
| 요약 HTML | One standalone HTML file with the meeting summary, decision reasoning when available, agenda, follow-ups and topic summaries |
| 전체 요약 MD | Summary, agenda, follow-ups and transcript topic summaries in one Markdown file |
| 안건 MD | Agenda background, discussions, decisions, open questions, participants and time ranges |
| F/U MD | Unchecked action items with current owner names, due dates, priority, carry-over status and evidence segment references |
| 전사 요약 MD | Overview, topic summaries and time ranges, keywords, transcription review notes and glossary |

The transcript summary uses the existing topic analysis; it does not generate a new summary or include every utterance. Use the transcript tab's existing downloads for the full transcript.

The HTML works offline and includes its own styles and scripts. Search filters the content cards, disclosure controls expand or collapse details, and checkboxes track reviewed follow-ups for the current viewing session. Checkbox changes do not update the application and reset when the file is reopened. Printing includes all content, including collapsed or search-filtered sections.

Exports use the current meeting title and speaker labels. Older meetings can be downloaded without generating a brief. Where a decision's rationale is not recorded, the export says so instead of presenting unverified reasoning.

Files are generated in the browser from the already loaded analysis result. The exporter does not attach application credentials, signed recording links, external scripts or remote styles. Meeting text is escaped before inclusion in HTML or Markdown. The downloaded file is a snapshot; subsequent edits in the app do not update it.
