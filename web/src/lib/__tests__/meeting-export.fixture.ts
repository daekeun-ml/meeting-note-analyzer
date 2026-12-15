import type { NotesDocument } from "@meeting-notes/shared";

export function exportFixture(): NotesDocument {
  return {
    version: 1, meetingId: "meeting-example", title: "제품 출시 점검", generatedAt: "2026-12-15T09:00:00Z",
    outputLanguage: "ko", detectedLanguage: "ko", durationSec: 3720, meetingType: "프로젝트 점검", purpose: "출시 준비 상황을 확인한다.",
    speakers: [
      { id: "S1", label: "새 담당자", role: "개발", confidence: 1, evidence: [], nameConfirmedByUser: true },
      { id: "S2", label: "화자 2", role: "기획", confidence: 0.6, evidence: [], reviewRequired: true },
    ],
    summary: { headline: "핵심 기능부터 단계적으로 출시한다.", overview: "품질 검증을 우선하고 추가 기능은 다음 배포로 나눴다.",
      keyDecisions: ["단계별 출시 확정"], keyDiscussions: [{ title: "품질 점검", detail: "배포 전 검증 범위를 논의했다." }],
      risksAndIssues: ["일정 변동 가능성"], nextSteps: ["검증 결과 확인"], markdown: "" },
    agenda: [{ id: "A1", title: "출시 범위", background: "검증 시간이 부족하다.", discussionPoints: ["핵심 기능을 우선한다."],
      decisions: ["단계별 출시 확정"], openQuestions: ["최종 출시일은 언제인가?"], participants: ["S1", "S2"], startSec: 61, endSec: 600, topicIds: ["T1"] }],
    followUps: [{ id: "F1", title: "검증 보고서 작성", ownerSpeakerId: "S1", ownerName: "이전 이름", dueHint: "금요일",
      priority: "high", status: "carried_over", carriedFrom: "지난 점검", evidenceSegmentIds: ["seg-001"] }],
    topics: [{ id: "T1", title: "검증 범위 확인", startSec: 3605, endSec: 3720, summary: "회귀 테스트 항목을 확정했다.", keywords: ["품질", "회귀 테스트"], segmentIds: ["seg-001"] }],
    notes: { markdown: "# 상세 회의록", sections: [] }, suggestions: [],
    brief: { headline: "단계별 출시로 위험을 줄인다.", decisions: [{ agendaId: "A1", decisionIndex: 0, decision: "단계별 출시 확정",
      process: "근거 없는 추측", rationaleStatus: "not_recorded", evidenceSegmentIds: ["seg-001", "seg-002"], evidence: [
        { segmentId: "seg-001", start: 63, speaker: "S1", text: "검증 일정을 먼저 정해야 합니다." },
        { segmentId: "seg-002", start: 77, speaker: "S2", text: "추가 기능의 우선순위를 확인하겠습니다." },
      ] }],
      followUpIds: ["F1"], openQuestions: [], omittedCounts: { decisions: 0, followUps: 0, openQuestions: 0 } },
    transcriptAnalysis: { primaryLanguage: "ko", languages: [{ code: "ko", share: 1 }],
      quality: { overall: "fair", issues: [{ type: "noise", description: "일부 발언에 잡음이 있습니다.", segmentIds: ["seg-001"] }] },
      glossary: [{ term: "QA", normalized: "품질 보증", kind: "acronym", notes: "출시 전 검증" }] },
  };
}
