export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

interface ApiOptions {
  method?: "GET" | "POST";
  body?: unknown;
  signal?: AbortSignal;
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? "GET",
      credentials: "same-origin",
      headers: options.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  } catch (error) {
    if ((error as { name?: string })?.name === "AbortError") throw error;
    throw new ApiError("Could not reach the app server. Check your connection and try again.", 0, "NETWORK");
  }

  const text = await response.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!response.ok) {
    const code = typeof data?.code === "string" ? data.code : undefined;
    const message =
      typeof data?.error === "string" && data.error
        ? data.error
        : response.status === 413
          ? "That file is too large. Use an image under 6 MB."
          : `The request did not complete (${response.status}). Try again.`;
    const error = new ApiError(message, response.status, code);
    if (response.status === 401 && (code === "SESSION_EXPIRED" || code === "AUTH_REQUIRED")) {
      window.dispatchEvent(new CustomEvent("margin:session-expired"));
    }
    throw error;
  }

  return data as T;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "Something went wrong. Try again.";
}
