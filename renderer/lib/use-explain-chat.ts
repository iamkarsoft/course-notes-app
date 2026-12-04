import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "@glaze/core/components";
import { explainChatApi, type ExplainChatMessage } from "./explain-chat-api";

export const explainChatKeys = {
  conversations: () => ["explainConversations"] as const,
};

export function useExplainConversations() {
  return useQuery({
    queryKey: explainChatKeys.conversations(),
    queryFn: () => explainChatApi.list(),
  });
}

export function useSaveExplainConversation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { id: string | null; messages: ExplainChatMessage[] }) =>
      explainChatApi.save(payload.id, payload.messages),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: explainChatKeys.conversations() });
    },
  });
}

export function useDeleteExplainConversation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: explainChatApi.delete,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: explainChatKeys.conversations() });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to delete conversation");
    },
  });
}
