import { queryOptions, useMutation, useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function api<T>(path: string, init: { method?: string; json?: unknown; form?: FormData } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: init.method ?? "GET",
      headers: init.json === undefined ? undefined : { "Content-Type": "application/json" },
      body: init.form ?? (init.json === undefined ? undefined : JSON.stringify(init.json)),
    });
  } catch {
    throw new ApiError("You seem to be offline. Check your connection and try again.", 0);
  }
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok) throw new ApiError(data?.error ?? "The server didn't answer properly. Try again.", response.status);
  return data as T;
}

/** Builds "?a=1&b=2", leaving out empty values. */
export function qs(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  const text = search.toString();
  return text ? `?${text}` : "";
}

export const apiQuery = <T>(path: string) => queryOptions({ queryKey: [path], queryFn: () => api<T>(path) });

/** Reads from the API. The previous result stays on screen while filters or pages change. */
export const useApi = <T>(path: string, enabled = true) => useQuery({ ...apiQuery<T>(path), placeholderData: keepPreviousData, enabled });

/** Writes to the API, then refreshes everything on screen: one payment can change many figures. */
export function useSave<Input, Output = { id: string }>(send: (input: Input) => Promise<Output>) {
  const client = useQueryClient();
  return useMutation({ mutationFn: send, onSuccess: () => client.invalidateQueries() });
}

export async function uploadFile(file: File, parentType: "order" | "transaction" | "expense", parentId: string, category: string) {
  const form = new FormData();
  form.set("file", file);
  form.set("parentType", parentType);
  form.set("parentId", parentId);
  form.set("category", category);
  return api<{ id: string }>("/files", { method: "POST", form });
}
