import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { metaTemplatesApi } from "./meta-templates-api";
import { toast } from "@glaze/core/components";

const metaTemplatesKey = ["metaTemplates"] as const;

export function useMetaTemplates() {
  return useQuery({
    queryKey: metaTemplatesKey,
    queryFn: () => metaTemplatesApi.list(),
  });
}

export function useCreateMetaTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ name, content }: { name: string; content: string }) => metaTemplatesApi.create(name, content),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: metaTemplatesKey });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to create template");
    },
  });
}

export function useUpdateMetaTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name, content }: { id: string; name: string; content: string }) =>
      metaTemplatesApi.update(id, name, content),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: metaTemplatesKey });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to update template");
    },
  });
}

export function useDeleteMetaTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: { id: string }) => metaTemplatesApi.delete(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: metaTemplatesKey });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to delete template");
    },
  });
}
