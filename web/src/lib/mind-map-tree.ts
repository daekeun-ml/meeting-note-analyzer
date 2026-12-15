import type { MindMapNode, MindMapNodeKind } from "@meeting-notes/shared";

export const mindMapKinds: Record<MindMapNodeKind, { label: string; color: string }> = {
  root: { label: "회의", color: "var(--color-ink)" },
  agenda: { label: "안건", color: "var(--color-accent)" },
  topic: { label: "주제", color: "var(--color-ink-2)" },
  decision: { label: "결정", color: "var(--color-success)" },
  question: { label: "미결", color: "var(--color-warning)" },
  followup: { label: "F/U", color: "var(--color-violet)" },
  risk: { label: "리스크", color: "var(--color-danger)" },
  suggestion: { label: "제안", color: "#5cc8e0" },
  note: { label: "메모", color: "var(--color-ink-3)" },
};

export interface MindMapBranch {
  node: MindMapNode;
  children: MindMapBranch[];
}

/** Rebuild the stored parent/child hierarchy, preserving the analyst's sibling order. */
export function mindMapTree(nodes: readonly MindMapNode[]): MindMapBranch | undefined {
  const root = nodes.find((node) => !node.parentId);
  if (!root) return undefined;

  const childrenByParent = new Map<string, MindMapNode[]>();
  for (const node of nodes) {
    if (!node.parentId) continue;
    const siblings = childrenByParent.get(node.parentId);
    if (siblings) siblings.push(node);
    else childrenByParent.set(node.parentId, [node]);
  }

  const visited = new Set<string>();
  function branch(node: MindMapNode): MindMapBranch {
    visited.add(node.id);
    const children: MindMapBranch[] = [];
    for (const child of childrenByParent.get(node.id) ?? []) {
      if (!visited.has(child.id)) children.push(branch(child));
    }
    return { node, children };
  }
  return branch(root);
}
