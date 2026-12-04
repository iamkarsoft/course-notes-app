import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { cvStoreApi, type DraftPromptKind } from "./cv-store-api";

const DRAFT_PROMPTS_KEY = ["draftPrompts"] as const;

export function useDraftPrompts() {
  return useQuery({
    queryKey: DRAFT_PROMPTS_KEY,
    queryFn: () => cvStoreApi.getDraftPrompts(),
  });
}

export function useSetDraftPrompt() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { kind: DraftPromptKind; prompt: string }) =>
      cvStoreApi.setDraftPrompt(payload),
    onSuccess: (prompts) => {
      queryClient.setQueryData(DRAFT_PROMPTS_KEY, prompts);
    },
  });
}
