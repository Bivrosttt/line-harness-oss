'use client'

import type { PromptTemplate } from '@/components/prompt-modal'

interface CcPromptButtonProps {
  prompts: PromptTemplate[]
}

export default function CcPromptButton({ prompts }: CcPromptButtonProps) {
  // CC prompt entry points are intentionally disabled in the operator UI.
  // Keep the component signature so existing pages can remove it incrementally
  // without changing their prompt configuration in the same release.
  void prompts
  return null
}
