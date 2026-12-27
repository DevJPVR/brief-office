/** Calls the building API and throws the server's message when it refuses. */
export const callApi = async <T>(path: string, method: "GET" | "POST" | "DELETE", body?: unknown): Promise<T> => {
  const response = await fetch(path, {
    method,
    cache: "no-store",
    ...(body === undefined
      ? {}
      : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(response.status, result.error ?? "Algo correu mal. Tenta de novo.");
  return result as T;
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const messageOf = (error: unknown) =>
  error instanceof ApiError ? error.message : "Sem ligação. Verifica a internet e tenta de novo.";
