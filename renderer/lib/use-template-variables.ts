import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { templateVariablesApi } from "./template-variables-api";
import { toast } from "@glaze/core/components";

const templateVariablesKey = ["templateVariables"] as const;

export function useTemplateVariables() {
  return useQuery({
    queryKey: templateVariablesKey,
    queryFn: () => templateVariablesApi.list(),
  });
}

export function useCreateTemplateVariable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ name, value }: { name: string; value: string }) => templateVariablesApi.create(name, value),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: templateVariablesKey });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to create variable");
    },
  });
}

export function useUpdateTemplateVariable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name, value }: { id: string; name: string; value: string }) =>
      templateVariablesApi.update(id, name, value),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: templateVariablesKey });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to update variable");
    },
  });
}

export function useDeleteTemplateVariable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: { id: string }) => templateVariablesApi.delete(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: templateVariablesKey });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to delete variable");
    },
  });
}
